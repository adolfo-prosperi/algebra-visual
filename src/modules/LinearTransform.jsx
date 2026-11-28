import { useState } from 'react'

export default function LinearTransform() {
  const [a, setA] = useState(1)
  const [b, setB] = useState(0)
  const [c, setC] = useState(0)
  const [d, setD] = useState(1)

  const det = a * d - b * c

  const controles = [
    { nombre: 'a', valor: a, cambiar: setA },
    { nombre: 'b', valor: b, cambiar: setB },
    { nombre: 'c', valor: c, cambiar: setC },
    { nombre: 'd', valor: d, cambiar: setD },
  ]

  return (
    <section>
      <h2>Transformaciones lineales 2D</h2>

      {controles.map((control) => (
        <div key={control.nombre} className="control">
          <label>
            {control.nombre} = {control.valor.toFixed(1)}
          </label>
          <input
            type="range"
            min="-3"
            max="3"
            step="0.1"
            value={control.valor}
            onChange={(e) => control.cambiar(Number(e.target.value))}
          />
        </div>
      ))}

      <p>
        Matriz: [[{a.toFixed(1)}, {b.toFixed(1)}], [{c.toFixed(1)}, {d.toFixed(1)}]]
      </p>
      <p>Determinante: {det.toFixed(2)}</p>
    </section>
  )
}