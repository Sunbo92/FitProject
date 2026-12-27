import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { db } from './db/db'
import { removeSpotterExercises } from './db/program'
import { requestPersistentStorage } from './db/storage'
import './styles.css'

void requestPersistentStorage()
void removeSpotterExercises(db)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
