import UIKit
import Foundation
import Darwin

// Function pointer signatures for React Native's exported C networking hooks
typealias RCTHTTPRequestInterceptor = @convention(block) (NSURLRequest) -> NSURLRequest?
typealias RCTSetCustomHTTPRequestInterceptorFunc = @convention(c) (RCTHTTPRequestInterceptor) -> Void

@main
class AppDelegate: UIResponder, UIApplicationDelegate {

  public static var activeSessionId: String? = nil

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // 1. Force HTTPCookieStorage to accept all cookies from Django backend
    HTTPCookieStorage.shared.cookieAcceptPolicy = .always

    // 2. Restore any persisted session ID from UserDefaults across app reloads
    if let savedSession = UserDefaults.standard.string(forKey: "ihms_sessionid"), !savedSession.isEmpty {
      AppDelegate.activeSessionId = savedSession
      print("[AppDelegate] Restored activeSessionId from UserDefaults: \(savedSession.prefix(8))...")
    }

    // 3. Listen to cookie changes (e.g. When /api/auth/login/ responds with Set-Cookie)
    NotificationCenter.default.addObserver(
      forName: .NSHTTPCookieManagerCookiesChanged,
      object: nil,
      queue: .main
    ) { _ in
      if let cookies = HTTPCookieStorage.shared.cookies {
        for cookie in cookies {
          if cookie.name == "sessionid" && !cookie.value.isEmpty {
            AppDelegate.activeSessionId = cookie.value
            UserDefaults.standard.set(cookie.value, forKey: "ihms_sessionid")
            UserDefaults.standard.synchronize()
            print("[AppDelegate] Captured sessionid cookie: \(cookie.value.prefix(8))...")
          }
        }
      }
    }

    // 4. Register custom HTTP request interceptor for React Native networking
    setupReactNativeRequestInterceptor()

    return true
  }

  private func setupReactNativeRequestInterceptor() {
    guard let handle = dlopen(nil, RTLD_NOW) else {
      print("[AppDelegate] dlopen failed")
      return
    }

    if let sym = dlsym(handle, "RCTSetCustomHTTPRequestInterceptor") {
      let setInterceptor = unsafeBitCast(sym, to: RCTSetCustomHTTPRequestInterceptorFunc.self)
      
      let interceptor: RCTHTTPRequestInterceptor = { request in
        guard let url = request.url as URL?,
              let host = url.host?.lowercased(),
              host.contains("payroll.coreal.in") || host.contains("coreal.in") else {
          return request
        }

        // Check if Cookie header already contains a valid sessionid
        let currentCookie = request.value(forHTTPHeaderField: "Cookie") ?? ""
        if currentCookie.contains("sessionid=") {
          return request
        }

        // Resolve session ID from in-memory cache, UserDefaults, or HTTPCookieStorage
        var sessionId: String? = AppDelegate.activeSessionId
        if sessionId == nil || sessionId?.isEmpty == true {
          sessionId = UserDefaults.standard.string(forKey: "ihms_sessionid")
        }
        if sessionId == nil || sessionId?.isEmpty == true {
          if let cookies = HTTPCookieStorage.shared.cookies {
            for c in cookies where c.name == "sessionid" && !c.value.isEmpty {
              sessionId = c.value
              AppDelegate.activeSessionId = c.value
              break
            }
          }
        }

        guard let validSessionId = sessionId, !validSessionId.isEmpty else {
          return request
        }

        // Also check if csrftoken is available
        var csrfToken: String? = nil
        if let cookies = HTTPCookieStorage.shared.cookies {
          for c in cookies where c.name == "csrftoken" && !c.value.isEmpty {
            csrfToken = c.value
            break
          }
        }

        guard let mutable = (request as NSURLRequest).mutableCopy() as? NSMutableURLRequest else {
          return request
        }

        var parts: [String] = []
        if !currentCookie.isEmpty {
          parts.append(currentCookie)
        }
        parts.append("sessionid=\(validSessionId)")
        if let csrf = csrfToken, !currentCookie.contains("csrftoken=") {
          parts.append("csrftoken=\(csrf)")
        }

        let cookieHeader = parts.joined(separator: "; ")
        mutable.setValue(cookieHeader, forHTTPHeaderField: "Cookie")
        print("[AppDelegate] Injected Cookie header into request: \(url.path)")
        return mutable as NSURLRequest
      }

      setInterceptor(interceptor)
      print("[AppDelegate] Successfully registered RCTSetCustomHTTPRequestInterceptor.")
    } else {
      print("[AppDelegate] Warning: RCTSetCustomHTTPRequestInterceptor symbol not found.")
    }
  }
}
