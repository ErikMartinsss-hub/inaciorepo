import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'

// Habilita a animação de entrada só quando há JavaScript; sem JS o conteúdo fica visível.
document.documentElement.classList.add('js')

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
