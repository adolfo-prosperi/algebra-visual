import { useState, useMemo, useRef, useCallback } from 'react'
import * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, Line, Grid, Html } from '@react-three/drei'
import { eigs } from 'mathjs'
import Formula from '../components/Formula'
import EditorSliders, {
  useMatrizEditable,
  useEstadoPersistente,
} from '../components/EditorSliders'
import EditorEjes, { generarMarcas, pasoLimpio } from '../components/EditorEjes'

const EPS = 1e-7
const COLORES_BASE = ['#ef4444', '#22c55e', '#3b82f6']
const COLORES_AUTOVECTORES = ['#a855f7', '#f97316', '#ec4899']

const fmt = (n) => (Math.abs(n) < 5e-3 ? 0 : n).toFixed(2)

const normalizar3 = ([x, y, z]) => {
  const norma = Math.hypot(x, y, z)
  return norma < EPS ? null : [x / norma, y / norma, z / norma]
}

const productoCruz = ([ax, ay, az], [bx, by, bz]) => [
  ay * bz - az * by,
  az * bx - ax * bz,
  ax * by - ay * bx,
]

function formatearComplejo({ re, im }) {
  const r = Math.abs(re) < 5e-3 ? 0 : re
  const i = Math.abs(im) < 5e-3 ? 0 : im

  if (i === 0) return r.toFixed(2)

  const absI = Math.abs(i)
  const parteIm = Math.abs(absI - 1) < 5e-3 ? 'i' : `${absI.toFixed(2)}i`

  if (r === 0) return i < 0 ? `-${parteIm}` : parteIm
  return `${r.toFixed(2)} ${i < 0 ? '-' : '+'} ${parteIm}`
}

function resolverCubica(c2, c1, c0) {
  const p = c1 - (c2 * c2) / 3
  const q = -c0 + (c1 * c2) / 3 - (2 * c2 * c2 * c2) / 27
  const disc = (q / 2) ** 2 + (p / 3) ** 3
  const desplazamiento = c2 / 3

  if (disc > 1e-10) {
    const raizDisc = Math.sqrt(disc)
    const u = Math.cbrt(-q / 2 + raizDisc)
    const v = Math.cbrt(-q / 2 - raizDisc)
    const real1 = u + v + desplazamiento
    const real23 = -(u + v) / 2 + desplazamiento
    const imag23 = (Math.sqrt(3) / 2) * Math.abs(u - v)
    return [
      { re: real1, im: 0 },
      { re: real23, im: imag23 },
      { re: real23, im: -imag23 },
    ]
  }

  if (Math.abs(p) < 1e-12) {
    return [
      { re: desplazamiento, im: 0 },
      { re: desplazamiento, im: 0 },
      { re: desplazamiento, im: 0 },
    ]
  }

  const r = 2 * Math.sqrt(-p / 3)
  const arg = Math.max(-1, Math.min(1, ((3 * q) / (2 * p)) * Math.sqrt(-3 / p)))
  const phi = Math.acos(arg)

  return [0, 1, 2].map((k) => ({
    re: r * Math.cos((phi - 2 * Math.PI * k) / 3) + desplazamiento,
    im: 0,
  }))
}

function autovectorRealPara(m, lambda) {
  const r0 = [m[0] - lambda, m[1], m[2]]
  const r1 = [m[3], m[4] - lambda, m[5]]
  const r2 = [m[6], m[7], m[8] - lambda]

  const candidatos = [
    productoCruz(r0, r1),
    productoCruz(r0, r2),
    productoCruz(r1, r2),
  ]

  let mejor = null
  let maxNorma = 0
  for (const c of candidatos) {
    const norma = Math.hypot(...c)
    if (norma > maxNorma) {
      maxNorma = norma
      mejor = c
    }
  }

  if (mejor && maxNorma > 1e-6) {
    return normalizar3(mejor)
  }

  const filaNoNula = [r0, r1, r2].find((r) => Math.hypot(...r) > 1e-6)
  if (!filaNoNula) return null

  const ref = Math.abs(filaNoNula[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]
  return normalizar3(productoCruz(filaNoNula, ref))
}

function analizarAutovalores3D(m) {
  const traza = m[0] + m[4] + m[8]
  const menores =
    (m[0] * m[4] - m[1] * m[3]) +
    (m[0] * m[8] - m[2] * m[6]) +
    (m[4] * m[8] - m[5] * m[7])
  const det =
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[1] * (m[3] * m[8] - m[5] * m[6]) +
    m[2] * (m[3] * m[7] - m[4] * m[6])

  const esDiagonal =
    Math.abs(m[1]) < EPS &&
    Math.abs(m[2]) < EPS &&
    Math.abs(m[3]) < EPS &&
    Math.abs(m[5]) < EPS &&
    Math.abs(m[6]) < EPS &&
    Math.abs(m[7]) < EPS

  const esEscalar =
    esDiagonal && Math.abs(m[0] - m[4]) < EPS && Math.abs(m[0] - m[8]) < EPS

  if (esEscalar) {
    return {
      traza,
      menores,
      det,
      esEscalar: true,
      autovalores: [
        { re: m[0], im: 0 },
        { re: m[0], im: 0 },
        { re: m[0], im: 0 },
      ],
      autovectoresReales: [
        { lambda: m[0], v: [1, 0, 0] },
        { lambda: m[0], v: [0, 1, 0] },
        { lambda: m[0], v: [0, 0, 1] },
      ],
    }
  }

  let autovalores = []
  let autovectoresReales = []

  try {
    const matriz = [
      [m[0], m[1], m[2]],
      [m[3], m[4], m[5]],
      [m[6], m[7], m[8]],
    ]
    const res = eigs(matriz)
    const vals = Array.isArray(res.values) ? res.values : res.values.toArray()

    autovalores = vals.map((val) =>
      typeof val === 'number'
        ? { re: val, im: 0 }
        : { re: val.re ?? 0, im: val.im ?? 0 }
    )

    if (Array.isArray(res.eigenvectors)) {
      for (const item of res.eigenvectors) {
        const lRe = typeof item.value === 'number' ? item.value : item.value.re
        const lIm = typeof item.value === 'number' ? 0 : item.value.im
        if (Math.abs(lIm) < 1e-5) {
          const vec = Array.isArray(item.vector)
            ? item.vector
            : item.vector.toArray()
          const esVecReal = vec.every(
            (c) => typeof c === 'number' || Math.abs(c.im ?? 0) < 1e-5
          )
          if (esVecReal) {
            const nums = vec.map((c) => (typeof c === 'number' ? c : c.re))
            const unit = normalizar3(nums)
            if (unit) autovectoresReales.push({ lambda: lRe, v: unit })
          }
        }
      }
    }
  } catch {
    autovalores = resolverCubica(traza, menores, det)
  }

  if (autovalores.length < 3) {
    autovalores = resolverCubica(traza, menores, det)
  }

  if (autovectoresReales.length === 0) {
    const realesUnicos = []
    for (const av of autovalores) {
      if (Math.abs(av.im) < 1e-5) {
        if (!realesUnicos.some((r) => Math.abs(r - av.re) < 1e-4)) {
          realesUnicos.push(av.re)
        }
      }
    }
    for (const l of realesUnicos) {
      const v = autovectorRealPara(m, l)
      if (v) autovectoresReales.push({ lambda: l, v })
    }
  }

  autovalores.sort((a, b) => {
    const aReal = Math.abs(a.im) < 5e-3
    const bReal = Math.abs(b.im) < 5e-3
    if (aReal !== bReal) return aReal ? -1 : 1
    if (Math.abs(b.re - a.re) > 5e-3) return b.re - a.re
    return b.im - a.im
  })

  return {
    traza,
    menores,
    det,
    esEscalar: false,
    autovalores,
    autovectoresReales,
  }
}

const ESQUINAS = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
]

const ARISTAS = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
]

const TRIANGULOS = [
  0, 1, 3, 0, 3, 2,
  4, 5, 7, 4, 7, 6,
  0, 1, 5, 0, 5, 4,
  2, 3, 7, 2, 7, 6,
  0, 2, 6, 0, 6, 4,
  1, 3, 7, 1, 7, 5,
]

const MAX_PASOS_POR_EJE = 14

const COLOR_GRILLA = [56 / 255, 189 / 255, 248 / 255]
const MODO_OSCURO =
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-color-scheme: dark)').matches
const COLOR_FONDO = MODO_OSCURO ? [18 / 255, 18 / 255, 18 / 255] : [1, 1, 1]

const ESTILO_MARCA = {
  fontSize: 11,
  fontFamily: 'KaTeX_Main, Georgia, "Times New Roman", serif',
  userSelect: 'none',
  pointerEvents: 'none',
}

const aplicar = (m, [x, y, z]) => [
  m[0] * x + m[1] * y + m[2] * z,
  m[3] * x + m[4] * y + m[5] * z,
  m[6] * x + m[7] * y + m[8] * z,
]

function inversa(m) {
  const [a, b, c, d, e, f, g, h, i] = m
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
  if (Math.abs(det) < 1e-9) return null
  return [
    (e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det,
    (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det,
    (d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det,
  ]
}

function recortar(o, dir, radio) {
  let t0 = -Infinity
  let t1 = Infinity
  for (let k = 0; k < 3; k++) {
    if (Math.abs(dir[k]) < 1e-9) {
      if (Math.abs(o[k]) > radio) return null
    } else {
      const ta = (-radio - o[k]) / dir[k]
      const tb = (radio - o[k]) / dir[k]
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

function lineasEspacio(m, radio) {
  const inv = inversa(m)

  const normasCol = [
    Math.hypot(m[0], m[3], m[6]),
    Math.hypot(m[1], m[4], m[7]),
    Math.hypot(m[2], m[5], m[8]),
  ]

  const pasos = normasCol.map((norma) =>
    pasoLimpio((radio * 2) / Math.max(norma, 1e-3), 10)
  )

  let rangos = [0, 1, 2].map((k) => [
    -MAX_PASOS_POR_EJE * pasos[k],
    MAX_PASOS_POR_EJE * pasos[k],
  ])

  if (inv) {
    const esquinasCaja = ESQUINAS.map((p) => p.map((v) => (v === 0 ? -radio : radio)))
    const antes = esquinasCaja.map((p) => aplicar(inv, p))
    rangos = [0, 1, 2].map((k) => {
      const paso = pasos[k]
      const valores = antes.map((p) => p[k])
      const lim = MAX_PASOS_POR_EJE * paso
      return [
        Math.max(-lim, Math.floor(Math.min(...valores) / paso) * paso),
        Math.min(lim, Math.ceil(Math.max(...valores) / paso) * paso),
      ]
    })
  }

  const valoresPaso = (k) => {
    const [desde, hasta] = rangos[k]
    const paso = pasos[k]
    const cantidad = Math.min(
      MAX_PASOS_POR_EJE * 2,
      Math.max(0, Math.round((hasta - desde) / paso))
    )
    const lista = []
    for (let idx = 0; idx <= cantidad; idx++) {
      lista.push(desde + idx * paso)
    }
    return lista
  }

  const listasValores = [0, 1, 2].map(valoresPaso)

  const puntos = []
  for (let k = 0; k < 3; k++) {
    const base = [0, 0, 0]
    base[k] = 1
    const dir = aplicar(m, base)
    if (Math.hypot(...dir) < 1e-9) continue

    const u = (k + 1) % 3
    const v = (k + 2) % 3
    for (const i of listasValores[u]) {
      for (const j of listasValores[v]) {
        const p = [0, 0, 0]
        p[u] = i
        p[v] = j
        const segmento = recortar(aplicar(m, p), dir, radio)
        if (segmento) puntos.push(...segmento)
      }
    }
  }

  const colores = puntos.map((punto) => {
    const lejos =
      Math.max(Math.abs(punto[0]), Math.abs(punto[1]), Math.abs(punto[2])) /
      radio
    const t = Math.max(0, Math.min(1, (lejos - 0.78) / 0.22))
    const intensidad = 1 - t * t
    return COLOR_GRILLA.map(
      (v, k) => COLOR_FONDO[k] + (v - COLOR_FONDO[k]) * intensidad
    )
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

const ESTILO_INPUT_MATRIZ = {
  width: '68px',
  padding: '6px 8px',
  textAlign: 'center',
  fontFamily: 'KaTeX_Main, Georgia, "Times New Roman", serif',
  fontSize: '17px',
  borderRadius: '6px',
  border: '1px solid #6b7280',
  background: 'transparent',
  color: 'inherit',
}

const OPCIONES_ANALISIS = [
  { id: 'det', nombre: 'Determinante', color: '#facc15' },
  { id: 'autovalores', nombre: 'Autovalores', color: '#38bdf8' },
  { id: 'autovectores', nombre: 'Autovectores', color: '#a855f7' },
  { id: 'inversa', nombre: 'Traza e Inversa', color: '#22c55e' },
]

export default function Transform3D() {
  const {
    m,
    textos,
    sliders,
    aplicarMatriz,
    cambiarDesdeInput,
    confirmarInput,
    cambiarDesdeSlider,
    editarSlider,
    aplicarRangoATodos,
    autoajustarSliders,
  } = useMatrizEditable('matriz-3d', [1, 0, 0, 0, 1, 0, 0, 0, 1])

  const [verEspacio, setVerEspacio] = useEstadoPersistente('ver-espacio-3d', true)
  const [ejes, setEjes] = useEstadoPersistente('ejes-3d', {
    x: { min: -10, max: 10 },
    y: { min: -10, max: 10 },
    z: { min: -10, max: 10 },
  })
  const [paneles, setPaneles] = useEstadoPersistente('paneles-3d', {
    det: false,
    autovalores: false,
    autovectores: false,
    inversa: false,
  })
  const [radioZoom, setRadioZoom] = useState(10)
  const controlsRef = useRef(null)

  const togglePanel = (id) => {
    setPaneles((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const maxAbsEje = Math.max(
    10,
    Math.abs(ejes.x.min),
    Math.abs(ejes.x.max),
    Math.abs(ejes.y.min),
    Math.abs(ejes.y.max),
    Math.abs(ejes.z.min),
    Math.abs(ejes.z.max)
  )

  const radioEspacio = Math.max(maxAbsEje, radioZoom)
  const pasoGrillaPiso = pasoLimpio(radioEspacio * 2, 16)
  const maxZoomOut = Math.max(300, maxAbsEje * 6)

  const actualizarZoomCamara = useCallback(() => {
    const ctrl = controlsRef.current
    if (!ctrl) return
    const dist = ctrl.object.position.distanceTo(ctrl.target)
    const radioDeseado = Math.max(10, pasoLimpio(dist * 1.4, 3))
    setRadioZoom((prev) => (prev === radioDeseado ? prev : radioDeseado))
  }, [])

  const centrarVista = () => {
    const ctrl = controlsRef.current
    if (!ctrl) return
    const dist = Math.min(maxZoomOut * 0.7, Math.max(10, maxAbsEje * 1.1))
    ctrl.target.set(0, 0, 0)
    ctrl.object.position.set(dist * 0.8, dist * 0.65, dist)
    ctrl.update()
  }

  const configEjes = useMemo(
    () => [
      {
        nombre: 'x',
        color: '#ef4444',
        min: ejes.x.min,
        max: ejes.x.max,
        marcas: generarMarcas(ejes.x.min, ejes.x.max, 14),
        punto: (n) => [n, 0, 0],
        desvio: [0, -(ejes.x.max - ejes.x.min) * 0.03, 0],
        posNombre: [ejes.x.max + (ejes.x.max - ejes.x.min) * 0.05, 0, 0],
      },
      {
        nombre: 'y',
        color: '#22c55e',
        min: ejes.y.min,
        max: ejes.y.max,
        marcas: generarMarcas(ejes.y.min, ejes.y.max, 14),
        punto: (n) => [0, n, 0],
        desvio: [(ejes.y.max - ejes.y.min) * 0.032, 0, 0],
        posNombre: [0, ejes.y.max + (ejes.y.max - ejes.y.min) * 0.05, 0],
      },
      {
        nombre: 'z',
        color: '#3b82f6',
        min: ejes.z.min,
        max: ejes.z.max,
        marcas: generarMarcas(ejes.z.min, ejes.z.max, 14),
        punto: (n) => [0, 0, n],
        desvio: [0, -(ejes.z.max - ejes.z.min) * 0.03, 0],
        posNombre: [0, 0, ejes.z.max + (ejes.z.max - ejes.z.min) * 0.05],
      },
    ],
    [ejes]
  )

  const analisis = useMemo(() => analizarAutovalores3D(m), [m])
  const { det } = analisis
  const invM = useMemo(() => inversa(m), [m])

  const vertices = ESQUINAS.map((p) => aplicar(m, p))

  const columnas = [
    [m[0], m[3], m[6]],
    [m[1], m[4], m[7]],
    [m[2], m[5], m[8]],
  ]

  const geometria = useMemo(() => {
    const posiciones = ESQUINAS.flatMap((p) => aplicar(m, p))
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(posiciones, 3))
    g.setIndex(TRIANGULOS)
    g.computeVertexNormals()
    return g
  }, [m])

  const espacioTransformado = useMemo(
    () => lineasEspacio(m, radioEspacio),
    [m, radioEspacio]
  )

  const largoAutovector = Math.max(1, radioEspacio * 0.15)
  const radioEsfera = Math.max(0.07, radioEspacio * 0.008)
  const mostrarVectoresPropios = paneles.autovectores

  return (
    <section>
      <h2>Transformaciones lineales 3D</h2>

      <div className="presets">
        {EJEMPLOS.map((ej) => (
          <button key={ej.nombre} type="button" onClick={() => aplicarMatriz(ej.m)}>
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

      <EditorEjes
        ejes={ejes}
        onChangeEjes={setEjes}
        onResetCamara={centrarVista}
      />

      <div style={{ height: 430 }}>
        <Canvas camera={{ position: [9, 7, 11], near: 0.1, far: 20000 }}>
          <ambientLight intensity={0.8} />
          <directionalLight position={[50, 50, 50]} />

          {verEspacio && espacioTransformado.puntos.length > 0 && (
            <Line
              points={espacioTransformado.puntos}
              vertexColors={espacioTransformado.colores}
              color="#ffffff"
              segments
              lineWidth={1.6}
            />
          )}

          <mesh geometry={geometria}>
            <meshStandardMaterial
              color="#facc15"
              transparent
              opacity={0.35}
              side={THREE.DoubleSide}
            />
          </mesh>

          {ARISTAS.map(([p, q], i) => (
            <Line
              key={`ar${i}`}
              points={[vertices[p], vertices[q]]}
              color="#facc15"
              lineWidth={2}
            />
          ))}

          {columnas.map((col, i) => (
            <group key={`col${i}`}>
              <Line
                points={[[0, 0, 0], col]}
                color={COLORES_BASE[i]}
                lineWidth={4}
              />
              <mesh position={col}>
                <sphereGeometry args={[radioEsfera]} />
                <meshStandardMaterial color={COLORES_BASE[i]} />
              </mesh>
            </group>
          ))}

          {mostrarVectoresPropios &&
            !analisis.esEscalar &&
            analisis.autovectoresReales.map((e, i) => {
              const color = COLORES_AUTOVECTORES[i % COLORES_AUTOVECTORES.length]
              const p1 = e.v.map((c) => -radioEspacio * c)
              const p2 = e.v.map((c) => radioEspacio * c)
              const punta = e.v.map((c) => largoAutovector * c)
              return (
                <group key={`eig${i}`}>
                  <Line
                    points={[p1, p2]}
                    color={color}
                    lineWidth={2}
                    dashed
                    dashSize={radioEspacio * 0.03}
                    gapSize={radioEspacio * 0.02}
                  />
                  <Line
                    points={[[0, 0, 0], punta]}
                    color={color}
                    lineWidth={3.5}
                  />
                  <mesh position={punta}>
                    <sphereGeometry args={[radioEsfera * 0.9]} />
                    <meshStandardMaterial color={color} />
                  </mesh>
                </group>
              )
            })}

          <Grid
            args={[radioEspacio * 2, radioEspacio * 2]}
            cellSize={pasoGrillaPiso}
            cellThickness={0.5}
            cellColor="#374151"
            sectionSize={pasoGrillaPiso * 5}
            sectionThickness={0.8}
            sectionColor="#4b5563"
            fadeDistance={maxZoomOut * 1.4}
            side={THREE.DoubleSide}
            infiniteGrid
          />

          {configEjes.map((eje) => (
            <group key={eje.nombre}>
              <Line
                points={[eje.punto(eje.min), eje.punto(eje.max)]}
                color={eje.color}
                lineWidth={1.8}
              />
              {eje.marcas.map((n) => (
                <Html
                  key={n}
                  center
                  position={eje.punto(n).map((v, k) => v + eje.desvio[k])}
                >
                  <span style={{ ...ESTILO_MARCA, color: eje.color }}>{n}</span>
                </Html>
              ))}
              <Html center position={eje.posNombre}>
                <span style={{ ...ESTILO_MARCA, color: eje.color, fontWeight: 'bold', fontSize: 13 }}>
                  {eje.nombre}
                </span>
              </Html>
            </group>
          ))}

          <OrbitControls
            ref={controlsRef}
            minDistance={0.5}
            maxDistance={maxZoomOut}
            onChange={actualizarZoomCamara}
          />
        </Canvas>
      </div>

      <p>
        <span style={{ color: '#ef4444' }}>Rojo</span>: dónde cae <Formula tex="(1, 0, 0)" />.{' '}
        <span style={{ color: '#22c55e' }}>Verde</span>: dónde cae <Formula tex="(0, 1, 0)" />.{' '}
        <span style={{ color: '#3b82f6' }}>Azul</span>: dónde cae <Formula tex="(0, 0, 1)" />.
        {mostrarVectoresPropios && (
          <>
            {' '}
            <span style={{ color: '#a855f7' }}>Violeta</span>,{' '}
            <span style={{ color: '#f97316' }}>naranja</span> y{' '}
            <span style={{ color: '#ec4899' }}>rosa</span>: autovectores reales.
          </>
        )}{' '}
        Usa la rueda del mouse para alejar o acercar.
      </p>

      {/* Única matriz 3x3 editable */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          margin: '16px 0',
        }}
      >
        <span style={{ fontSize: '19px' }}>
          <Formula tex="A =" />
        </span>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, auto)',
            gap: '8px',
            padding: '10px 14px',
            borderLeft: '2px solid currentColor',
            borderRight: '2px solid currentColor',
            borderRadius: '10px',
          }}
        >
          {m.map((_, i) => (
            <input
              key={NOMBRES[i]}
              type="text"
              inputMode="decimal"
              aria-label={NOMBRES[i]}
              value={textos[i]}
              onChange={(e) => cambiarDesdeInput(i, e.target.value)}
              onBlur={() => confirmarInput(i)}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              style={ESTILO_INPUT_MATRIZ}
            />
          ))}
        </div>
      </div>

      <EditorSliders
        nombres={NOMBRES}
        valores={m}
        sliders={sliders}
        columnas={3}
        onCambiarSlider={cambiarDesdeSlider}
        onEditarSlider={editarSlider}
        onAplicarATodos={aplicarRangoATodos}
        onAutoajustar={autoajustarSliders}
      />

      {/* Botones para elegir qué calcular/mostrar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: '8px',
          margin: '22px 0 14px',
        }}
      >
        {OPCIONES_ANALISIS.map((op) => {
          const on = Boolean(paneles[op.id])
          return (
            <button
              key={op.id}
              type="button"
              onClick={() => togglePanel(op.id)}
              style={{
                borderColor: on ? op.color : undefined,
                boxShadow: on ? `0 0 0 1px ${op.color}` : undefined,
                fontWeight: on ? 'bold' : undefined,
              }}
            >
              {on ? '✓ ' : ''}
              {op.nombre}
            </button>
          )
        })}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {paneles.det && (
          <div
            style={{
              padding: '14px 16px',
              borderRadius: '10px',
              border: '1px solid #facc15',
            }}
          >
            <h3 style={{ marginTop: 0, color: '#facc15' }}>Determinante</h3>
            <Formula block tex={`\\det A = ${fmt(det)}`} />
            <p style={{ marginBottom: 0 }}>
              El volumen del paralelepípedo amarillo es{' '}
              <Formula tex={`|\\det A| = ${fmt(Math.abs(det))}`} />.
              {det < 0 && ' El determinante es negativo: la transformación invierte la orientación.'}
              {Math.abs(det) < 5e-3 && ' El cubo quedó aplastado en un plano (o menos): volumen 0.'}
            </p>
          </div>
        )}

        {paneles.autovalores && (
          <div
            style={{
              padding: '14px 16px',
              borderRadius: '10px',
              border: '1px solid #38bdf8',
            }}
          >
            <h3 style={{ marginTop: 0, color: '#38bdf8' }}>Autovalores</h3>
            <p>Polinomio característico:</p>
            <Formula
              block
              tex={`\\lambda^3 - (${fmt(analisis.traza)})\\lambda^2 + (${fmt(analisis.menores)})\\lambda - (${fmt(det)}) = 0`}
            />
            {analisis.autovalores.map((av, idx) => (
              <p
                key={idx}
                style={{
                  marginBottom: idx === analisis.autovalores.length - 1 ? 0 : undefined,
                }}
              >
                <Formula tex={`\\lambda_${idx + 1} = ${formatearComplejo(av)}`} />
              </p>
            ))}
          </div>
        )}

        {paneles.autovectores && (
          <div
            style={{
              padding: '14px 16px',
              borderRadius: '10px',
              border: '1px solid #a855f7',
            }}
          >
            <h3 style={{ marginTop: 0, color: '#a855f7' }}>Autovectores</h3>
            {analisis.esEscalar ? (
              <p style={{ marginBottom: 0 }}>
                La matriz es un múltiplo de la identidad (<Formula tex={`\\lambda = ${fmt(m[0])}`} />): todas
                las direcciones del espacio son autovectores.
              </p>
            ) : (
              analisis.autovectoresReales.map((e, i) => (
                <p
                  key={`vec-txt-${i}`}
                  style={{
                    color: COLORES_AUTOVECTORES[i % COLORES_AUTOVECTORES.length],
                    marginBottom:
                      i === analisis.autovectoresReales.length - 1 ? 0 : undefined,
                  }}
                >
                  <Formula
                    tex={`\\lambda = ${fmt(e.lambda)} \\;\\Rightarrow\\; v \\approx (${fmt(e.v[0])},\\, ${fmt(e.v[1])},\\, ${fmt(e.v[2])})`}
                  />
                </p>
              ))
            )}
          </div>
        )}

        {paneles.inversa && (
          <div
            style={{
              padding: '14px 16px',
              borderRadius: '10px',
              border: '1px solid #22c55e',
            }}
          >
            <h3 style={{ marginTop: 0, color: '#22c55e' }}>Traza e Inversa</h3>
            <Formula
              block
              tex={`\\operatorname{tr}(A) = ${fmt(m[0])} + ${fmt(m[4])} + ${fmt(m[8])} = ${fmt(analisis.traza)}`}
            />
            {!invM ? (
              <p style={{ marginBottom: 0 }}>
                Como <Formula tex="\\det A = 0" />, la matriz es singular y <strong>no tiene inversa</strong>.
              </p>
            ) : (
              <Formula
                block
                tex={`A^{-1} = \\begin{pmatrix} ${fmt(invM[0])} & ${fmt(invM[1])} & ${fmt(invM[2])} \\\\ ${fmt(invM[3])} & ${fmt(invM[4])} & ${fmt(invM[5])} \\\\ ${fmt(invM[6])} & ${fmt(invM[7])} & ${fmt(invM[8])} \\end{pmatrix}`}
              />
            )}
          </div>
        )}
      </div>
    </section>
  )
}