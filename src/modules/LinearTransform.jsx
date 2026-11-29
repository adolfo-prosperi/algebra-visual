import { useState, Fragment } from 'react'
import { Mafs, Coordinates, Line, Vector, Polygon } from 'mafs'
import Formula from '../components/Formula'
import 'mafs/core.css'
import 'mafs/font.css'

const EPS = 1e-9
const COLORES_AUTOVECTORES = ['#a855f7', '#f97316']

// Evita mostrar "-0.00"
const fmt = (n) => (Math.abs(n) < 5e-3 ? 0 : n).toFixed(2)

const normalizar = ([x, y]) => {
  const norma = Math.hypot(x, y)
  return [x / norma, y / norma]
}

// Calcula autovalores y autovectores de [[a, b], [c, d]]
function calcularAutovectores(a, b, c, d) {
  const traza = a + d
  const det = a * d - b * c
  const disc = traza * traza - 4 * det // discriminante de λ² - traza·λ + det

  // Discriminante negativo: autovalores complejos, no hay direcciones fijas
  if (disc < -EPS) {
    return { tipo: 'complejos', traza, det, disc, lista: [] }
  }

  const esDiagonal = Math.abs(b) < EPS && Math.abs(c) < EPS

  if (esDiagonal && Math.abs(a - d) < EPS) {
    // Múltiplo de la identidad: todas las direcciones son autovectores
    return {
      tipo: 'escalar',
      traza,
      det,
      disc,
      lista: [
        { lambda: a, v: [1, 0] },
        { lambda: a, v: [0, 1] },
      ],
    }
  }

  if (esDiagonal) {
    return {
      tipo: 'real',
      traza,
      det,
      disc,
      lista: [
        { lambda: a, v: [1, 0] },
        { lambda: d, v: [0, 1] },
      ],
    }
  }

  const raiz = Math.sqrt(Math.max(disc, 0))
  const l1 = (traza + raiz) / 2
  const l2 = (traza - raiz) / 2

  // Una solución de (A - λI)v = 0
  const vectorPara = (l) => (Math.abs(b) > EPS ? [b, l - a] : [l - d, c])

  if (disc < EPS) {
    // Autovalor doble y matriz no diagonal: una sola dirección
    return {
      tipo: 'repetido',
      traza,
      det,
      disc,
      lista: [{ lambda: l1, v: vectorPara(l1) }],
    }
  }

  return {
    tipo: 'real',
    traza,
    det,
    disc,
    lista: [
      { lambda: l1, v: vectorPara(l1) },
      { lambda: l2, v: vectorPara(l2) },
    ],
  }
}

export default function LinearTransform() {
  const [a, setA] = useState(2)
  const [b, setB] = useState(1)
  const [c, setC] = useState(1)
  const [d, setD] = useState(2)

  const det = a * d - b * c
  const aut = calcularAutovectores(a, b, c, d)

  const transformar = ([x, y]) => [a * x + b * y, c * x + d * y]

  const N = 10
  const rango = Array.from({ length: 2 * N + 1 }, (_, i) => i - N)

  const poner = (na, nb, nc, nd) => {
    setA(na)
    setB(nb)
    setC(nc)
    setD(nd)
  }

  const ejemplos = [
    { nombre: 'Identidad', m: [1, 0, 0, 1] },
    { nombre: 'Estiramiento', m: [2, 0, 0, 0.5] },
    { nombre: 'Corte', m: [1, 1, 0, 1] },
    { nombre: 'Rotación 90°', m: [0, -1, 1, 0] },
    { nombre: 'Simétrica', m: [2, 1, 1, 2] },
    { nombre: 'Det = 0', m: [1, 2, 2, 4] },
    { nombre: 'Reflexión', m: [1, 0, 0, -1] },
  ]

  const controles = [
    { nombre: 'a', valor: a, cambiar: setA },
    { nombre: 'b', valor: b, cambiar: setB },
    { nombre: 'c', valor: c, cambiar: setC },
    { nombre: 'd', valor: d, cambiar: setD },
  ]

  return (
    <section>
      <h2>Transformaciones lineales 2D</h2>

      <div className="presets">
        {ejemplos.map((ej) => (
          <button key={ej.nombre} onClick={() => poner(...ej.m)}>
            {ej.nombre}
          </button>
        ))}
      </div>

      <Mafs
        height={400}
        viewBox={{ x: [-5, 5], y: [-5, 5] }}
        preserveAspectRatio="contain"
      >
        {/* Ejes y grilla original, fija */}
        <Coordinates.Cartesian />

        {/* Grilla transformada: verticales (x = k) */}
        {rango.map((k) => (
          <Line.Segment
            key={`v${k}`}
            point1={transformar([k, -N])}
            point2={transformar([k, N])}
            color="#4f9cf9"
            opacity={0.9}
            weight={2}
          />
        ))}

        {/* Grilla transformada: horizontales (y = k) */}
        {rango.map((k) => (
          <Line.Segment
            key={`h${k}`}
            point1={transformar([-N, k])}
            point2={transformar([N, k])}
            color="#4f9cf9"
            opacity={0.9}
            weight={2}
          />
        ))}

        {/* Imagen del cuadrado unitario */}
        <Polygon
          points={[[0, 0], [a, c], [a + b, c + d], [b, d]]}
          color="#facc15"
        />

        {/* Vectores base transformados */}
        <Vector tail={[0, 0]} tip={[a, c]} color="#ef4444" />
        <Vector tail={[0, 0]} tip={[b, d]} color="#22c55e" />

        {/* Autovectores: recta de su dirección y vector unitario */}
        {aut.lista.map((e, i) => {
          const u = normalizar(e.v)
          return (
            <Fragment key={`e${i}`}>
              <Line.ThroughPoints
                point1={[0, 0]}
                point2={u}
                color={COLORES_AUTOVECTORES[i]}
                style="dashed"
                weight={2}
              />
              <Vector tail={[0, 0]} tip={u} color={COLORES_AUTOVECTORES[i]} />
            </Fragment>
          )
        })}
      </Mafs>

      <p>
        <span style={{ color: '#ef4444' }}>Rojo</span>: dónde cae (1, 0).{' '}
        <span style={{ color: '#22c55e' }}>Verde</span>: dónde cae (0, 1).{' '}
        <span style={{ color: '#a855f7' }}>Violeta</span> y{' '}
        <span style={{ color: '#f97316' }}>naranja</span>: autovectores.
      </p>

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

      <Formula
        block
        tex={`A = \\begin{pmatrix} ${fmt(a)} & ${fmt(b)} \\\\ ${fmt(c)} & ${fmt(d)} \\end{pmatrix}`}
      />
      <Formula
        block
        tex={`\\det A = (${fmt(a)})(${fmt(d)}) - (${fmt(b)})(${fmt(c)}) = ${fmt(det)}`}
      />

      <h3>Autovalores y autovectores</h3>
      <p>Polinomio característico:</p>
      <Formula
        block
        tex={`\\lambda^2 - (${fmt(aut.traza)})\\lambda + (${fmt(aut.det)}) = 0`}
      />

      {aut.tipo === 'complejos' && (
        <p>
          Los autovalores son complejos: {fmt(aut.traza / 2)} ±{' '}
          {fmt(Math.sqrt(-aut.disc) / 2)}i. No hay autovectores reales: ninguna
          dirección queda fija (pasa, por ejemplo, con las rotaciones).
        </p>
      )}

      {aut.tipo === 'escalar' && (
        <p>
          La matriz es un múltiplo de la identidad: λ = {fmt(a)} y todas las
          direcciones son autovectores.
        </p>
      )}

      {aut.tipo === 'repetido' && (
        <p>
          Autovalor doble: hay una sola dirección de autovectores (no es
          diagonalizable).
        </p>
      )}

      {aut.lista.map((e, i) => {
        const u = normalizar(e.v)
        return (
          <p key={i} style={{ color: COLORES_AUTOVECTORES[i] }}>
            <Formula
              tex={`\\lambda = ${fmt(e.lambda)} \\;\\Rightarrow\\; v \\approx (${fmt(u[0])},\\, ${fmt(u[1])})`}
            />
          </p>
        )
      })}
    </section>
  )
}
