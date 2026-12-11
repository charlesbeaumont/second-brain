import SwiftUI

@main
struct SecondBrainApp: App {
  @State private var model = BrainModel()

  var body: some Scene {
    WindowGroup {
      BrainHomeView(model: model)
    }
  }
}
