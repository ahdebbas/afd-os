import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import './duo.css'
import './ios.css'
import './home.css'
import './experience.css'
import './mobile/mobile.css'
import './mobile/duo.css'
import './mobile/training.css'
import './mobile/phone.css'
import './mobile/workout.css'
import { isNativeApp } from './platform'

if (isNativeApp()) document.documentElement.dataset.nativeApp = ''

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
