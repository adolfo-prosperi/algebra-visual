import { useState } from 'react'
import LinearTransform from './modules/LinearTransform'
import Transform3D from './modules/Transform3D'
import './App.css'

export default function App() {
  const [modulo, setModulo] = useState('2d')

  return (
    <main>
      <h1>Álgebra Visual</h1>

      <div className="presets">
        <button onClick={() => setModulo('2d')}>Matrices 2×2</button>
        <button onClick={() => setModulo('3d')}>Matrices 3×3</button>
      </div>

      {modulo === '2d' ? <LinearTransform /> : <Transform3D />}
    </main>
  )
}