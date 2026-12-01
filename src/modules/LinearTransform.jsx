import { useState, useEffect, Fragment } from 'react'
import { Mafs, Coordinates, Line, Vector, Polygon, Plot, usePaneContext } from 'mafs'
import Formula from '../components/Formula'
import EditorSliders, {
  useMatrizEditable,
  useEstadoPersistente,
} from '../components/EditorSliders'
import EditorEjes, { pasoLimpio } from '../components/EditorEjes'
import 'mafs/core.css'
import 'mafs/font.css'

const EPS = 1e-9
const COLORES_AUTOVECTORES = ['#a855f7', '#f97316']

const fmt = (n) => (Math.abs(n) < 5e-3 ? 0 : n).toFixed(2)

const normalizar = ([x, y]) => {
  const norma = Math.hypot(x, y)
  return [x / norma, y / norma]
}

function lineasInfinitas2D(a, b, c, d, xMin, xMax, yMin, yMax) {
  const det = a * d - b * c
  if (Math.abs(det) < 1e-7) return null

  const absDet = Math.abs(det)
  const spanX = Math.max(xMax - xMin, 1e-3)
  const spanY = Math.max(yMax - yMin, 1e-3)
  const span = Math.max(spanX, spanY)

  const padX = spanX * 0.25
  const padY = spanY * 0.25
  const esquinas = [
    [xMin - padX, yMin - padY],
    [xMax + padX, yMin - padY],
    [xMin - padX, yMax + padY],
    [xMax + padX, yMax + padY],
  ]

  const normaCol1 = Math.hypot(a, c)
  const normaCol2 = Math.hypot(b, d)

  const paso1 = pasoLimpio((span * Math.max(normaCol2, 1e-4)) / absDet, 22)
  const paso2 = pasoLimpio((span * Math.max(normaCol1, 1e-4)) / absDet, 22)

  const proy1 = esquinas.map(([x, y]) => (-d * x + b * y) / (-paso1 * det))
  const k1Min = Math.floor(Math.min(...proy1))
  const k1Max = Math.ceil(Math.max(...proy1))
  const verticales = []
  for (let k = k1Min; k <= k1Max && verticales.length < 160; k++) {
    verticales.push(k * paso1)
  }

  const proy2 = esquinas.map(([x, y]) => (-c * x + a * y) / (paso2 * det))
  const k2Min = Math.floor(Math.min(...proy2))
  const k2Max = Math.ceil(Math.max(...proy2))
  const horizontales = []
  for (let k = k2Min; k <= k2Max && horizontales.length < 160; k++) {
    horizontales.push(k * paso2)
  }

  return { verticales, horizontales }
}

function PlanoDeformadoInfinito({ a, b, c, d, fallbackBounds }) {
  const pane = usePaneContext()
  const [xMin, xMax] = pane?.xPaneRange ?? fallbackBounds.x
  const [yMin, yMax] = pane?.yPaneRange ?? fallbackBounds.y

  const span = Math.max(xMax - xMin, yMax - yMin)
  const pasoEjes = pasoLimpio(span, 12)
  const formatearMarca = (n) =>
    Math.abs(n) < pasoEjes * 1e-4 ? '' : String(Number(n.toPrecision(6)))

  const grilla = lineasInfinitas2D(a, b, c, d, xMin, xMax, yMin, yMax)

  const columna1 = [a, c]
  const columna2 = [b, d]
  const direccionImagen =
    Math.hypot(...columna1) > 1e-9
      ? columna1
      : Math.hypot(...columna2) > 1e-9
        ? columna2
        : null

  return (
    <>
      <Coordinates.Cartesian
        xAxis={{ lines: pasoEjes, labels: formatearMarca }}
        yAxis={{ lines: pasoEjes, labels: formatearMarca }}
      />

      {grilla &&
        grilla.verticales.map((k) => (
          <Line.ThroughPoints
            key={`v${k}`}
            point1={[a * k, c * k]}
            point2={[a * k + b, c * k + d]}
            color="#38bdf8"
            opacity={0.85}
            weight={1.8}
          />
        ))}

      {grilla &&
        grilla.horizontales.map((k) => (
          <Line.ThroughPoints
            key={`h${k}`}
            point1={[b * k, d * k]}
            point2={[b * k + a, d * k + c]}
            color="#38bdf8"
            opacity={0.85}
            weight={1.8}
          />
        ))}

      {!grilla && direccionImagen && (
        <Line.ThroughPoints
          point1={[0, 0]}
          point2={direccionImagen}
          color="#38bdf8"
          weight={3}
        />
      )}
    </>
  )
}

function calcularAutovectores(a, b, c, d) {
  const traza = a + d
  const det = a * d - b * c
  const disc = traza * traza - 4 * det

  if (disc < -EPS) {
    return { tipo: 'complejos', traza, det, disc, lista: [] }
  }

  const esDiagonal = Math.abs(b) < EPS && Math.abs(c) < EPS

  if (esDiagonal && Math.abs(a - d) < EPS) {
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

  const vectorPara = (l) => (Math.abs(b) > EPS ? [b, l - a] : [l - d, c])

  if (disc < EPS) {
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

export default function LinearTransform() {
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
  } = useMatrizEditable('matriz-2d', [2, 1, 1, 2])

  const [ejes, setEjes] = useEstadoPersistente('ejes-2d', {
    x: { min: -10, max: 10 },
    y: { min: -10, max: 10 },
  })
  const [vistaKey, setVistaKey] = useState(0)
  const [paneles, setPaneles] = useEstadoPersistente('paneles-2d', {
    det: false,
    autovalores: false,
    autovectores: false,
    inversa: false,
  })
  const [t, setT] = useState(1)
  const [animando, setAnimando] = useState(false)
  const corriendo = animando && t < 1

  useEffect(() => {
    if (!corriendo) return undefined
    const id = setInterval(() => setT((p) => Math.min(1, p + 0.02)), 30)
    return () => clearInterval(id)
  }, [corriendo])

  const togglePanel = (id) => {
    setPaneles((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const [a, b, c, d] = m
  const pa = 1 + (a - 1) * t
  const pb = b * t
  const pc = c * t
  const pd = 1 + (d - 1) * t

  const det = a * d - b * c
  const aut = calcularAutovectores(a, b, c, d)

  const mitad = Math.max(
    10,
    Math.abs(ejes.x.min),
    Math.abs(ejes.x.max),
    Math.abs(ejes.y.min),
    Math.abs(ejes.y.max)
  )

  const ejemplos = [
    { nombre: 'Identidad', m: [1, 0, 0, 1] },
    { nombre: 'Estiramiento', m: [2, 0, 0, 0.5] },
    { nombre: 'Corte', m: [1, 1, 0, 1] },
    { nombre: 'Rotación 90°', m: [0, -1, 1, 0] },
    { nombre: 'Simétrica', m: [2, 1, 1, 2] },
    { nombre: 'Det = 0', m: [1, 2, 2, 4] },
    { nombre: 'Reflexión', m: [1, 0, 0, -1] },
  ]

  const nombres = ['a', 'b', 'c', 'd']
  const largoVectorEigen = Math.max(1, mitad * 0.15)
  const mostrarVectoresPropios = paneles.autovectores

  return (
    <section>
      <h2>Transformaciones lineales 2D</h2>

      <div className="presets">
        {ejemplos.map((ej) => (
          <button
            key={ej.nombre}
            type="button"
            onClick={() => {
              aplicarMatriz(ej.m)
              setAnimando(false)
              setT(1)
            }}
          >
            {ej.nombre}
          </button>
        ))}
      </div>

      <EditorEjes
        ejes={ejes}
        onChangeEjes={(nuevos) => {
          setEjes(nuevos)
          setVistaKey((k) => k + 1)
        }}
        onResetCamara={() => setVistaKey((k) => k + 1)}
      />

      <Mafs
        key={vistaKey}
        height={420}
        viewBox={{
          x: [ejes.x.min, ejes.x.max],
          y: [ejes.y.min, ejes.y.max],
        }}
        zoom={{ min: 0.002, max: 50 }}
        preserveAspectRatio="contain"
      >
        <PlanoDeformadoInfinito
          a={pa}
          b={pb}
          c={pc}
          d={pd}
          fallbackBounds={{
            x: [ejes.x.min, ejes.x.max],
            y: [ejes.y.min, ejes.y.max],
          }}
        />

        <Polygon
          points={[[0, 0], [pa, pc], [pa + pb, pc + pd], [pb, pd]]}
          color="#facc15"
        />

        <Plot.Parametric
          xy={(s) => [
            pa * Math.cos(s) + pb * Math.sin(s),
            pc * Math.cos(s) + pd * Math.sin(s),
          ]}
          t={[0, 2 * Math.PI]}
          color="#e879f9"
          weight={2}
        />

        <Vector tail={[0, 0]} tip={[pa, pc]} color="#ef4444" />
        <Vector tail={[0, 0]} tip={[pb, pd]} color="#22c55e" />

        {mostrarVectoresPropios &&
          aut.lista.map((e, i) => {
            const u = normalizar(e.v)
            const tip = [u[0] * largoVectorEigen, u[1] * largoVectorEigen]
            return (
              <Fragment key={`e${i}`}>
                <Line.ThroughPoints
                  point1={[0, 0]}
                  point2={u}
                  color={COLORES_AUTOVECTORES[i]}
                  style="dashed"
                  weight={2}
                />
                <Vector tail={[0, 0]} tip={tip} color={COLORES_AUTOVECTORES[i]} />
              </Fragment>
            )
          })}
      </Mafs>

      <div className="control" style={{ margin: '12px 0 4px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '6px',
          }}
        >
          <span>
            Transformación t = {t.toFixed(2)}{' '}
            <span style={{ opacity: 0.65, fontSize: '12.5px' }}>(0 = identidad, 1 = A)</span>
          </span>
          <button
            type="button"
            onClick={() => {
              if (corriendo) {
                setAnimando(false)
              } else {
                if (t >= 1) setT(0)
                setAnimando(true)
              }
            }}
          >
            {corriendo ? '⏸ Pausar' : '▶ Reproducir'}
          </button>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={t}
          onChange={(e) => {
            setAnimando(false)
            setT(Number(e.target.value))
          }}
        />
      </div>

      <p>
        <span style={{ color: '#ef4444' }}>Rojo</span>: dónde cae <Formula tex="(1, 0)" />.{' '}
        <span style={{ color: '#22c55e' }}>Verde</span>: dónde cae <Formula tex="(0, 1)" />.{' '}
        <span style={{ color: '#e879f9' }}>Rosa</span>: círculo unitario transformado.
        {mostrarVectoresPropios && (
          <>
            {' '}
            <span style={{ color: '#a855f7' }}>Violeta</span> y{' '}
            <span style={{ color: '#f97316' }}>naranja</span>: autovectores.
          </>
        )}{' '}
        Usa la rueda del mouse para hacer zoom y arrastra para moverte.
      </p>

      {/* Única matriz 2x2 editable */}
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
            gridTemplateColumns: 'repeat(2, auto)',
            gap: '8px',
            padding: '10px 14px',
            borderLeft: '2px solid currentColor',
            borderRight: '2px solid currentColor',
            borderRadius: '10px',
          }}
        >
          {m.map((_, i) => (
            <input
              key={nombres[i]}
              type="text"
              inputMode="decimal"
              aria-label={nombres[i]}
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
        nombres={nombres}
        valores={m}
        sliders={sliders}
        columnas={2}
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
            <Formula
              block
              tex={`\\det A = (${fmt(a)})(${fmt(d)}) - (${fmt(b)})(${fmt(c)}) = ${fmt(det)}`}
            />
            <p style={{ marginBottom: 0 }}>
              El área del paralelogramo amarillo es{' '}
              <Formula tex={`|\\det A| = ${fmt(Math.abs(det))}`} />.
              {det < 0 && ' El determinante es negativo: invierte la orientación.'}
              {Math.abs(det) < 5e-3 && ' El plano quedó aplastado sobre una recta (o un punto): área 0.'}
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
              tex={`\\lambda^2 - (${fmt(aut.traza)})\\lambda + (${fmt(aut.det)}) = 0`}
            />
            {aut.tipo === 'complejos' ? (
              <p style={{ marginBottom: 0 }}>
                Autovalores complejos conjugados:{' '}
                <Formula
                  tex={`\\lambda_{1,2} = ${fmt(aut.traza / 2)} \\pm ${fmt(Math.sqrt(-aut.disc) / 2)}i`}
                />
              </p>
            ) : (
              aut.lista.map((e, i) => (
                <p key={i} style={{ marginBottom: i === aut.lista.length - 1 ? 0 : undefined }}>
                  <Formula tex={`\\lambda_${i + 1} = ${fmt(e.lambda)}`} />
                </p>
              ))
            )}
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
            {aut.tipo === 'complejos' && (
              <p style={{ marginBottom: 0 }}>
                No hay autovectores reales: ninguna dirección queda fija (pasa,
                por ejemplo, con las rotaciones).
              </p>
            )}
            {aut.tipo === 'escalar' && (
              <p style={{ marginBottom: 0 }}>
                La matriz es un múltiplo de la identidad (<Formula tex={`\\lambda = ${fmt(a)}`} />): todas las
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
                <p
                  key={i}
                  style={{
                    color: COLORES_AUTOVECTORES[i],
                    marginBottom: i === aut.lista.length - 1 ? 0 : undefined,
                  }}
                >
                  <Formula
                    tex={`\\lambda = ${fmt(e.lambda)} \\;\\Rightarrow\\; v \\approx (${fmt(u[0])},\\, ${fmt(u[1])})`}
                  />
                </p>
              )
            })}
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
            <Formula block tex={`\\operatorname{tr}(A) = ${fmt(a)} + ${fmt(d)} = ${fmt(a + d)}`} />
            {Math.abs(det) < 1e-6 ? (
              <p style={{ marginBottom: 0 }}>
                Como <Formula tex="\\det A = 0" />, la matriz es singular y <strong>no tiene inversa</strong>.
              </p>
            ) : (
              <Formula
                block
                tex={`A^{-1} = \\begin{pmatrix} ${fmt(d / det)} & ${fmt(-b / det)} \\\\ ${fmt(-c / det)} & ${fmt(a / det)} \\end{pmatrix}`}
              />
            )}
          </div>
        )}
      </div>
    </section>
  )
}