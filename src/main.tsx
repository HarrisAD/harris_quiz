import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initAudio } from './utils/sounds'
import { isChristmas, appName } from './utils/theme'

if (isChristmas()) document.documentElement.classList.add('christmas')
document.title = appName()

// iPhones only allow sound once the page has been touched, so wake the
// audio on every tap rather than on page load.
document.addEventListener('pointerdown', initAudio)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
