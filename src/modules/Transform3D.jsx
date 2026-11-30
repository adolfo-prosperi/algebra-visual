import { useState, useMemo } from 'react'
import * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, Line, Grid, Html } from '@react-three/drei'
import Formula from '../components/Formula'

// Evita mostrar "-0.00"
const fmt = (n) => (Math.abs(n) < 5e-3 ? 0 : n).toFixed(2)

// Los 8 vértices del cubo unitario (de (0,0,0) a (1,1,1))
const ESQUINAS = [
  [0, 0, 0], // 0
  [1, 0, 0], // 1
  [0, 1, 0], // 2
  [1, 1, 0], // 3
  [0, 0, 1], // 4
  [1, 0, 1], // 5
  [0, 1, 1], // 6
  [1, 1, 1], // 7
]

// Las 12 aristas: cada par son los números de dos vértices unidos por una arista
const ARISTAS = [
  [0, 1], [2, 3], [4, 5], [6, 7], // en dirección x
  [0, 2], [1, 3], [4, 6], [5, 7], // en dirección y
  [0, 4], [1, 5], [2, 6], [3, 7], // en dirección z
]

// Las 6 caras, cada una partida en 2 triángulos (3 vértices cada uno)
const TRIANGULOS = [
  0, 1, 3, 0, 3, 2, // cara de abajo (z = 0)
  4, 5, 7, 4, 7, 6, // cara de arriba (z = 1)
  0, 1, 5, 0, 5, 4, // cara y = 0
  2, 3, 7, 2, 7, 6, // cara y = 1
  0, 2, 6, 0, 6, 4, // cara x = 0
  1, 3, 7, 1, 7, 5, // cara x = 1
]

const COLORES_BASE = ['#ef4444', '#22c55e', '#3b82f6']

// Números que se muestran sobre cada eje
const MARCAS = [-4, -3, -2, -1, 1, 2, 3, 4]

// La grilla deformada se dibuja dentro de la caja de -RADIO a RADIO en cada eje,
// y se va desvaneciendo hacia los bordes para que no se note dónde termina
const RADIO = 8
const MAX_POSICIONES = 24

// Color de la grilla deformada y color del fondo de la página (negro o blanco
// según el tema del sistema). Desvanecer = mezclar el color con el del fondo.
const COLOR_GRILLA = [79 / 255, 156 / 255, 249 / 255]
const MODO_OSCURO =
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-color-scheme: dark)').matches
const COLOR_FONDO = MODO_OSCURO ? [18 / 255, 18 / 255, 18 / 255] : [1, 1, 1]

// Los tres ejes: su color, cómo se arma un punto sobre él y cuánto
// se corre el número para que no quede tapado por la línea
const EJES = [
  { nombre: 'x', color: '#ef4444', punto: (n) => [n, 0, 0], desvio: [0, -0.25, 0] },
  { nombre: 'y', color: '#22c55e', punto: (n) => [0, n, 0], desvio: [0.3, 0, 0] },
  { nombre: 'z', color: '#3b82f6', punto: (n) => [0, 0, n], desvio: [0, -0.25, 0] },
]

const ESTILO_MARCA = {
  fontSize: 12,
  fontFamily: 'monospace',
  userSelect: 'none',
  pointerEvents: 'none',
}

// Aplica la matriz 3x3 (guardada como lista de 9 números, fila por fila) a un punto
const aplicar = (m, [x, y, z]) => [
  m[0] * x + m[1] * y + m[2] * z,
  m[3] * x + m[4] * y + m[5] * z,
  m[6] * x + m[7] * y + m[8] * z,
]

// Inversa de una matriz 3x3 (lista de 9 números), o null si det = 0
function inversa(m) {
  const [a, b, c, d, e, f, g, h, i] = m
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
  if (Math.abs(det) < 1e-6) return null
  return [
    (e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det,
    (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det,
    (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det,
  ]
}

// Recorta la recta o + t·dir para que quede dentro de la caja.
// Devuelve los dos extremos del segmento, o null si la recta no pasa por la caja.
function recortar(o, dir) {
  let t0 = -Infinity
  let t1 = Infinity
  for (let k = 0; k < 3; k++) {
    if (Math.abs(dir[k]) < 1e-9) {
      if (Math.abs(o[k]) > RADIO) return null
    } else {
      const ta = (-RADIO - o[k]) / dir[k]
      const tb = (RADIO - o[k]) / dir[k]
      t0 = Math.max(t0, Math.min(ta, tb))
      t1 = Math.min(t1, Math.max(ta, tb))
    }
  }
  if (!(t0 < t1)) return null
  return [
    [o[0] + t0 * dir[0], o[1] + t0 * dir[1], o[2] + t0 * dir[2]],
    [o[0] + t1 * dir[0], o[1] + t1 * dir[1], o[2] + t1 * dir[2]],
  ]
}

// Arma las líneas de la grilla deformada para que llenen TODA la caja.
// Idea: la inversa lleva la caja de vuelta a la grilla original y ahí se ve
// qué líneas hacen falta. Después se transforma cada una y se recorta a la caja.
function lineasEspacio(m) {
  const inv = inversa(m)

  // Rango de posiciones (para x, y, z) de las líneas originales a transformar
  let rangos = [[-RADIO, RADIO], [-RADIO, RADIO], [-RADIO, RADIO]]
  if (inv) {
    const esquinasCaja = ESQUINAS.map((p) => p.map((v) => (v === 0 ? -RADIO : RADIO)))
    const antes = esquinasCaja.map((p) => aplicar(inv, p))
    rangos = [0, 1, 2].map((k) => {
      const valores = antes.map((p) => p[k])
      return [
        Math.max(-MAX_POSICIONES, Math.floor(Math.min(...valores))),
        Math.min(MAX_POSICIONES, Math.ceil(Math.max(...valores))),
      ]
    })
  }

  const enteros = ([desde, hasta]) =>
    Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i)

  const puntos = []
  // k = 0, 1, 2: líneas paralelas al eje x, y, z
  for (let k = 0; k < 3; k++) {
    const base = [0, 0, 0]
    base[k] = 1
    const dir = aplicar(m, base) // dirección de la línea ya transformada
    if (Math.hypot(...dir) < 1e-9) continue

    const u = (k + 1) % 3
    const v = (k + 2) % 3
    for (const i of enteros(rangos[u])) {
      for (const j of enteros(rangos[v])) {
        const p = [0, 0, 0]
        p[u] = i
        p[v] = j
        const segmento = recortar(aplicar(m, p), dir)
        if (segmento) puntos.push(...segmento)
      }
    }
  }

  // Un color por punto: pleno cerca del centro y igual al fondo en los bordes de la caja
  const colores = puntos.map((punto) => {
    const lejos = Math.max(Math.abs(punto[0]), Math.abs(punto[1]), Math.abs(punto[2])) / RADIO
    const intensidad = Math.max(0, 1 - lejos * lejos)
    return COLOR_GRILLA.map((v, k) => COLOR_FONDO[k] + (v - COLOR_FONDO[k]) * intensidad)
  })

  return { puntos, colores }
}

const NOMBRES = ['m11', 'm12', 'm13', 'm21', 'm22', 'm23', 'm31', 'm32', 'm33']

const EJEMPLOS = [
  { nombre: 'Identidad', m: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
  { nombre: 'Estiramiento', m: [2, 0, 0, 0, 1, 0, 0, 0, 0.5] },
  { nombre: 'Rotación 90° (eje z)', m: [0, -1, 0, 1, 0, 0, 0, 0, 1] },
  { nombre: 'Corte', m: [1, 1, 0, 0, 1, 0, 0, 0, 1] },
  { nombre: 'Det = 0', m: [1, 0, 0, 0, 1, 0, 0, 0, 0] },
]

export default function Transform3D() {
  // La matriz es una lista de 9 números: [m11, m12, m13, m21, m22, m23, m31, m32, m33]
  const [m, setM] = useState([1, 0, 0, 0, 1, 0, 0, 0, 1])

  // Si se muestra o no el espacio deformado (true = se muestra)
  const [verEspacio, setVerEspacio] = useState(true)

  // Cambia un solo número de la lista y guarda la lista nueva
  const cambiar = (i, valor) => {
    const nueva = [...m]
    nueva[i] = valor
    setM(nueva)
  }

  const det =
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[1] * (m[3] * m[8] - m[5] * m[6]) +
    m[2] * (m[3] * m[7] - m[4] * m[6])

  // Vértices del cubo ya transformado (para dibujar las aristas)
  const vertices = ESQUINAS.map((p) => aplicar(m, p))

  // Las columnas de la matriz: adónde caen (1,0,0), (0,1,0) y (0,0,1)
  const columnas = [
    [m[0], m[3], m[6]],
    [m[1], m[4], m[7]],
    [m[2], m[5], m[8]],
  ]

  // Caras del paralelepípedo (se rehace cada vez que cambia la matriz)
  const geometria = useMemo(() => {
    const posiciones = ESQUINAS.flatMap((p) => aplicar(m, p))
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(posiciones, 3))
    g.setIndex(TRIANGULOS)
    g.computeVertexNormals()
    return g
  }, [m])

  // Todo el espacio deformado, ya recortado a la caja (se rehace al cambiar la matriz)
  const espacioTransformado = useMemo(() => lineasEspacio(m), [m])

  return (
    <section>
      <h2>Transformaciones lineales 3D</h2>

      <div className="presets">
        {EJEMPLOS.map((ej) => (
          <button key={ej.nombre} onClick={() => setM(ej.m)}>
            {ej.nombre}
          </button>
        ))}
      </div>

      <label style={{ display: 'block', margin: '8px 0' }}>
        <input
          type="checkbox"
          checked={verEspacio}
          onChange={(e) => setVerEspacio(e.target.checked)}
        />{' '}
        Mostrar el espacio deformado (grilla 3D)
      </label>

      <div style={{ height: 400 }}>
        <Canvas camera={{ position: [5, 4, 6] }}>
          <ambientLight intensity={0.8} />
          <directionalLight position={[5, 5, 5]} />

          {/* Todo el espacio transformado por la matriz */}
          {verEspacio && espacioTransformado.puntos.length > 0 && (
            <Line
              points={espacioTransformado.puntos}
              vertexColors={espacioTransformado.colores}
              color="#ffffff"
              segments
              lineWidth={1}
            />
          )}

          {/* Caras del cubo transformado */}
          <mesh geometry={geometria}>
            <meshStandardMaterial
              color="#facc15"
              transparent
              opacity={0.35}
              side={THREE.DoubleSide}
            />
          </mesh>

          {/* Aristas del cubo transformado */}
          {ARISTAS.map(([p, q], i) => (
            <Line
              key={`ar${i}`}
              points={[vertices[p], vertices[q]]}
              color="#facc15"
              lineWidth={2}
            />
          ))}

          {/* Imágenes de los vectores base: las columnas de la matriz */}
          {columnas.map((col, i) => (
            <group key={`col${i}`}>
              <Line
                points={[[0, 0, 0], col]}
                color={COLORES_BASE[i]}
                lineWidth={4}
              />
              <mesh position={col}>
                <sphereGeometry args={[0.07]} />
                <meshStandardMaterial color={COLORES_BASE[i]} />
              </mesh>
            </group>
          ))}

          {/* Grilla en el piso (plano x-z), una celda por unidad */}
          <Grid
            args={[10, 10]}
            cellSize={1}
            cellThickness={0.8}
            cellColor="#4b5563"
            sectionSize={5}
            sectionThickness={1.2}
            sectionColor="#9ca3af"
            fadeDistance={30}
            side={THREE.DoubleSide}
            infiniteGrid
          />

          {/* Ejes originales con sus números: rojo = x, verde = y, azul = z */}
          {EJES.map((eje) => (
            <group key={eje.nombre}>
              <Line
                points={[eje.punto(-4), eje.punto(4)]}
                color={eje.color}
                lineWidth={1.5}
              />
              {MARCAS.map((n) => (
                <Html
                  key={n}
                  center
                  position={eje.punto(n).map((v, k) => v + eje.desvio[k])}
                >
                  <span style={{ ...ESTILO_MARCA, color: eje.color }}>{n}</span>
                </Html>
              ))}
              <Html center position={eje.punto(4.7)}>
                <span style={{ ...ESTILO_MARCA, color: eje.color, fontWeight: 'bold' }}>
                  {eje.nombre}
                </span>
              </Html>
            </group>
          ))}

          <OrbitControls minDistance={2} maxDistance={14} />
        </Canvas>
      </div>

      <p>
        <span style={{ color: '#ef4444' }}>Rojo</span>: dónde cae (1, 0, 0).{' '}
        <span style={{ color: '#22c55e' }}>Verde</span>: dónde cae (0, 1, 0).{' '}
        <span style={{ color: '#3b82f6' }}>Azul</span>: dónde cae (0, 0, 1).{' '}
        La grilla <span style={{ color: '#4f9cf9' }}>celeste</span> es todo el
        espacio después de aplicar la matriz (se desvanece hacia los bordes
        porque no se puede dibujar infinito); la grilla gris del piso es la
        referencia y no se mueve. Arrastrá con el mouse para girar la escena.
      </p>

      <div className="matriz3">
        {m.map((valor, i) => (
          <div key={NOMBRES[i]} className="control">
            <label>
              {NOMBRES[i]} = {valor.toFixed(1)}
            </label>
            <input
              type="range"
              min="-3"
              max="3"
              step="0.1"
              value={valor}
              onChange={(e) => cambiar(i, Number(e.target.value))}
            />
          </div>
        ))}
      </div>

      <Formula
        block
        tex={`A = \\begin{pmatrix} ${fmt(m[0])} & ${fmt(m[1])} & ${fmt(m[2])} \\\\ ${fmt(m[3])} & ${fmt(m[4])} & ${fmt(m[5])} \\\\ ${fmt(m[6])} & ${fmt(m[7])} & ${fmt(m[8])} \\end{pmatrix}`}
      />
      <Formula block tex={`\\det A = ${fmt(det)}`} />

      <p>
        El volumen del paralelepípedo amarillo es |det A| = {fmt(Math.abs(det))}.
        {det < 0 && ' El determinante es negativo: la transformación invierte la orientación.'}
        {Math.abs(det) < 5e-3 && ' El cubo quedó aplastado en un plano (o menos): volumen 0.'}
      </p>
    </section>
  )
}