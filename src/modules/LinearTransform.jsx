import { useState } from 'react'
import { Mafs, Coordinates, Line, Vector, Polygon } from 'mafs'
import 'mafs/core.css'
import 'mafs/font.css'

export default function LinearTransform() {
  const [a, setA] = useState(1)
  const [b, setB] = useState(0)
  const [c, setC] = useState(0)
  const [d, setD] = useState(1)

  const det = a * d - b * c

  // Aplica la matriz [[a, b], [c, d]] a un punto [x, y]
  const transformar = ([x, y]) => [a * x + b * y, c * x + d * y]

  // Números enteros de -10 a 10: una línea de la grilla por cada uno
  const N = 10
  const rango = Array.from({ length: 2 * N + 1 }, (_, i) => i - N)

  const controles = [
    { nombre: 'a', valor: a, cambiar: setA },
    { nombre: 'b', valor: b, cambiar: setB },
    { nombre: 'c', valor: c, cambiar: setC },
    { nombre: 'd', valor: d, cambiar: setD },
  ]

  return (
    <section>
      <h2>Transformaciones lineales 2D</h2>

      <Mafs
        height={400}
        viewBox={{ x: [-5, 5], y: [-5, 5] }}
        preserveAspectRatio="contain"
      >
        {/* Ejes y grilla original, fija */}
        <Coordinates.Cartesian />

        {/* Grilla deformada: líneas verticales (x = k) */}
        {rango.map((k) => (
          <Line.Segment
            key={`v${k}`}
            point1={transformar([k, -N])}
            point2={transformar([k, N])}
            color="#4f9cf9"
            opacity={0.5}
            weight={1.5}
          />
        ))}

        {/* Grilla deformada: líneas horizontales (y = k) */}
        {rango.map((k) => (
          <Line.Segment
            key={`h${k}`}
            point1={transformar([-N, k])}
            point2={transformar([N, k])}
            color="#4f9cf9"
            opacity={0.5}
            weight={1.5}
          />
        ))}

        {/* Imagen del cuadrado unitario: su área es |determinante| */}
        <Polygon
          points={[[0, 0], [a, c], [a + b, c + d], [b, d]]}
          color="#facc15"
        />

        {/* Vectores base transformados */}
        <Vector tail={[0, 0]} tip={[a, c]} color="#ef4444" />
        <Vector tail={[0, 0]} tip={[b, d]} color="#22c55e" />
      </Mafs>

      <p>
        <span style={{ color: '#ef4444' }}>Rojo</span>: dónde cae (1, 0).{' '}
        <span style={{ color: '#22c55e' }}>Verde</span>: dónde cae (0, 1).
      </p>

      {controles.map((control) => (
        <div key={control.nombre} className="control">
          <label>
            {control.nombre} = {control.valor.toFixed(1)}
          </label>
          <input
            type="range"
            min="-5"
            max="5"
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