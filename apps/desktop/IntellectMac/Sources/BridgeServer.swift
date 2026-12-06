import Foundation
import Darwin

struct BrowserBridgeContext: Decodable {
    let title: String
    let url: String
    let text: String
    let description: String?
    let extractedAt: String?
}

struct AppleNotesBridgeNote: Decodable {
    let title: String
    let content: String
    let sourceUrl: String?
    let sourceTitle: String?
}

/// A deliberately small loopback-only HTTP server used by the Chrome companion.
/// It binds to 127.0.0.1, accepts only bounded JSON POSTs, and exposes no route
/// that can read anything from the Mac. Apple Notes writes still require a local
/// user confirmation in the app.
final class LocalBridgeServer {
    static let port: UInt16 = 42817

    private let queue = DispatchQueue(label: "org.openintellect.mac.bridge", qos: .utility)
    private let clientQueue = DispatchQueue(label: "org.openintellect.mac.bridge.clients", qos: .utility, attributes: .concurrent)
    private var serverFD: Int32 = -1
    private var isRunning = false
    private let onContext: (BrowserBridgeContext) -> Void
    private let onNote: (AppleNotesBridgeNote) -> Void

    init(onContext: @escaping (BrowserBridgeContext) -> Void, onNote: @escaping (AppleNotesBridgeNote) -> Void) {
        self.onContext = onContext
        self.onNote = onNote
    }

    func start() {
        guard !isRunning else { return }
        isRunning = true
        queue.async { [weak self] in self?.listen() }
    }

    func stop() {
        guard isRunning else { return }
        isRunning = false
        let fd = serverFD
        serverFD = -1
        if fd >= 0 {
            shutdown(fd, SHUT_RDWR)
            close(fd)
        }
    }

    private func listen() {
        let fd = socket(AF_INET, SOCK_STREAM, 0)
        guard fd >= 0 else { perror("Intellect bridge socket"); return }

        var reuse: Int32 = 1
        setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &reuse, socklen_t(MemoryLayout<Int32>.size))

        var address = sockaddr_in()
        address.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        address.sin_family = sa_family_t(AF_INET)
        address.sin_port = LocalBridgeServer.port.bigEndian
        address.sin_addr = in_addr(s_addr: inet_addr("127.0.0.1"))
        let bindResult = withUnsafePointer(to: &address) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                Darwin.bind(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
            }
        }
        guard bindResult == 0 else {
            perror("Intellect bridge bind")
            close(fd)
            return
        }
        guard Darwin.listen(fd, SOMAXCONN) == 0 else {
            perror("Intellect bridge listen")
            close(fd)
            return
        }
        serverFD = fd

        while isRunning {
            var clientAddress = sockaddr()
            var addressLength = socklen_t(MemoryLayout<sockaddr>.size)
            let client = withUnsafeMutablePointer(to: &clientAddress) { pointer in
                Darwin.accept(fd, pointer, &addressLength)
            }
            if client < 0 {
                if isRunning { continue }
                break
            }
            clientQueue.async { [weak self] in self?.handle(client) }
        }
        close(fd)
    }

    private func handle(_ client: Int32) {
        defer { shutdown(client, SHUT_RDWR); close(client) }
        let request = readRequest(from: client)
        let response = response(for: request)
        response.withUnsafeBytes { bytes in
            guard let baseAddress = bytes.baseAddress else { return }
            _ = Darwin.write(client, baseAddress, bytes.count)
        }
    }

    private func readRequest(from client: Int32) -> Data? {
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 8_192)
        let headerMarker = Data("\r\n\r\n".utf8)
        var expectedBodyLength: Int?

        while data.count <= 1_050_000 {
            let count = buffer.withUnsafeMutableBytes { bytes in
                Darwin.read(client, bytes.baseAddress, bytes.count)
            }
            guard count > 0 else { return nil }
            data.append(buffer, count: count)

            if expectedBodyLength == nil, let headerEnd = data.range(of: headerMarker) {
                let header = String(decoding: data[..<headerEnd.lowerBound], as: UTF8.self)
                let contentLength = header.split(separator: "\r\n").first(where: {
                    $0.lowercased().hasPrefix("content-length:")
                }).flatMap { Int($0.split(separator: ":", maxSplits: 1).last?.trimmingCharacters(in: .whitespaces) ?? "") }
                // GET/OPTIONS requests normally have no body. Do not wait for
                // the browser to close the connection before answering them.
                guard let contentLength else { return data }
                guard contentLength >= 0, contentLength <= 1_000_000 else { return nil }
                expectedBodyLength = contentLength
                let bodyStart = headerEnd.upperBound
                if data.count - bodyStart >= contentLength { return data }
            } else if let expectedBodyLength, let headerEnd = data.range(of: headerMarker), data.count - headerEnd.upperBound >= expectedBodyLength {
                return data
            }
        }
        return nil
    }

    private func response(for request: Data?) -> Data {
        guard let request else { return http(status: "400 Bad Request", body: "Invalid request.") }
        let marker = Data("\r\n\r\n".utf8)
        guard let headerEnd = request.range(of: marker) else { return http(status: "400 Bad Request", body: "Malformed request.") }
        let header = String(decoding: request[..<headerEnd.lowerBound], as: UTF8.self)
        let firstLine = header.split(separator: "\r\n").first.map(String.init) ?? ""
        if firstLine.hasPrefix("OPTIONS ") { return http(status: "204 No Content", body: "", contentType: "text/plain") }
        if firstLine.hasPrefix("GET /health ") { return http(status: "200 OK", body: "{\"ok\":true}", contentType: "application/json") }
        let isContext = firstLine.hasPrefix("POST /v1/context ")
        let isNote = firstLine.hasPrefix("POST /v1/note ")
        guard isContext || isNote else { return http(status: "404 Not Found", body: "Not found.") }

        let bodyStart = headerEnd.upperBound
        let body = request.subdata(in: bodyStart..<request.count)
        do {
            if isContext {
                let context = try JSONDecoder().decode(BrowserBridgeContext.self, from: body)
                guard !context.url.isEmpty, !context.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                    return http(status: "422 Unprocessable Entity", body: "Context is empty.")
                }
                DispatchQueue.main.async { [onContext] in onContext(context) }
                return http(status: "200 OK", body: "{\"ok\":true}", contentType: "application/json")
            }
            let note = try JSONDecoder().decode(AppleNotesBridgeNote.self, from: body)
            guard !note.title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  !note.content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  note.title.count <= 240,
                  note.content.count <= 4_000 else {
                return http(status: "422 Unprocessable Entity", body: "Note is empty or too large.")
            }
            DispatchQueue.main.async { [onNote] in onNote(note) }
            return http(status: "200 OK", body: "{\"ok\":true}", contentType: "application/json")
        } catch {
            return http(status: "400 Bad Request", body: "Invalid context JSON.")
        }
    }

    private func http(status: String, body: String, contentType: String = "text/plain") -> Data {
        let bodyData = Data(body.utf8)
        let headers = [
            "HTTP/1.1 \(status)",
            "Content-Type: \(contentType); charset=utf-8",
            "Content-Length: \(bodyData.count)",
            "Access-Control-Allow-Origin: *",
            "Access-Control-Allow-Methods: POST, OPTIONS",
            "Access-Control-Allow-Headers: Content-Type",
            "Connection: close",
            "",
            "",
        ].joined(separator: "\r\n")
        return Data(headers.utf8) + bodyData
    }
}
