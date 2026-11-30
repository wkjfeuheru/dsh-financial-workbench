import { ConfigProvider } from 'antd'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'
import './system.css'

createRoot(document.getElementById('root')!).render(
  <ConfigProvider theme={{ token: { colorPrimary: '#116c56' } }}>
    <QueryClientProvider client={new QueryClient()}>
      <App />
    </QueryClientProvider>
  </ConfigProvider>,
)
