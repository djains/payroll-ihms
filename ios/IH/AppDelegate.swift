import FirebaseCore
import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // Push notifications (Firebase Cloud Messaging) need Firebase configured before React Native starts.
    if FirebaseApp.app() == nil {
      FirebaseApp.configure()
    }
    return true
  }
}
