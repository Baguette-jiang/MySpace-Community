import { createRoot } from 'react-dom/client'
import { Component, type ReactNode } from 'react'
import { App } from './app'
import './style.css'
import './responsive.css'
import './sync.css'
import './daily.css'
import './assistant.css'
import './phone-tools.css'
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <main className="loading">
        <h2>界面加载失败</h2>
        <p>本地数据仍保存在数据库中。</p>
        <button
          className="primary"
          onClick={() => {
            location.hash = 'home'
            location.reload()
          }}
        >
          重新打开首页
        </button>
      </main>
    ) : (
      this.props.children
    )
  }
}
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
)
