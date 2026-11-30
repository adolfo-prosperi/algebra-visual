import { useState, useEffect } from 'react'

const memoriaEstados = new Map()
const memoriaMatrices = new Map()

// Conserva cualquier estado al cambiar entre las vistas 2D y 3D
export function useEstadoPersistente(clave, valorInicial) {
  const [valor, setValor] = useState(() =>
    memoriaEstados.has(clave) ? memoriaEstados.get(clave) : valorInicial
  )

  useEffect(() => {
    memoriaEstados.set(clave, valor)
  }, [clave, valor])

  return [valor, setValor]
}

// Calcula un intervalo simétrico y un paso limpio según la magnitud del número
export function calcularRangoCoherente(valor) {
  const abs = Math.abs(valor)
  if (abs <= 3) {
    return { min: -3, max: 3, step: 0.1 }
  }

  const mag = Math.pow(10, Math.floor(Math.log10(abs)))
  const norm = abs / mag

  let mult = 10
  if (norm <= 1.5) mult = 2
  else if (norm <= 3.5) mult = 5
  else if (norm <= 7.5) mult = 10
  else mult = 20

  const limite = mult * mag
  const step = Number((limite / 100).toPrecision(1))
  return { min: -limite, max: limite, step }
}

const redondearSegunPaso = (valor, step) => {
  const decimales = (String(step).split('.')[1] || '').length
  return Number(valor.toFixed(Math.min(decimales, 6)))
}

// Hook que sincroniza la matriz, los inputs de texto y los rangos de cada slider,
// conservando los valores al cambiar entre 2x2 y 3x3.
export function useMatrizEditable(clave, valoresIniciales) {
  const guardado = memoriaMatrices.get(clave)

  const [m, setM] = useState(() => guardado?.m ?? valoresIniciales)
  const [textos, setTextos] = useState(
    () => guardado?.textos ?? valoresIniciales.map(String)
  )
  const [sliders, setSliders] = useState(
    () =>
      guardado?.sliders ??
      valoresIniciales.map((v) => ({ ...calcularRangoCoherente(v), custom: false }))
  )

  useEffect(() => {
    memoriaMatrices.set(clave, { m, textos, sliders })
  }, [clave, m, textos, sliders])

  const aplicarMatriz = (nueva) => {
    setM(nueva)
    setTextos(nueva.map(String))
    setSliders(nueva.map((v) => ({ ...calcularRangoCoherente(v), custom: false })))
  }

  const cambiarDesdeInput = (i, texto) => {
    const nuevosTextos = [...textos]
    nuevosTextos[i] = texto
    setTextos(nuevosTextos)

    const num = parseFloat(texto.replace(',', '.'))
    if (!Number.isFinite(num)) return

    const nueva = [...m]
    nueva[i] = num
    setM(nueva)

    setSliders((prev) => {
      const copia = [...prev]
      const actual = copia[i]
      if (!actual.custom) {
        copia[i] = { ...calcularRangoCoherente(num), custom: false }
      } else if (num < actual.min || num > actual.max) {
        const auto = calcularRangoCoherente(num)
        copia[i] = {
          ...actual,
          min: Math.min(actual.min, auto.min),
          max: Math.max(actual.max, auto.max),
        }
      }
      return copia
    })
  }

  const confirmarInput = (i) => {
    const nuevosTextos = [...textos]
    nuevosTextos[i] = String(m[i])
    setTextos(nuevosTextos)
  }

  const cambiarDesdeSlider = (i, rawValor) => {
    const limpio = redondearSegunPaso(rawValor, sliders[i].step)
    const nueva = [...m]
    nueva[i] = limpio
    setM(nueva)

    const nuevosTextos = [...textos]
    nuevosTextos[i] = String(limpio)
    setTextos(nuevosTextos)
  }

  const editarSlider = (i, campo, num) => {
    if (!Number.isFinite(num)) return
    let nuevoValorMatriz = m[i]

    setSliders((prev) => {
      const copia = [...prev]
      const s = { ...copia[i], custom: true }

      if (campo === 'min') {
        s.min = num
        if (s.max <= s.min) s.max = s.min + s.step
      } else if (campo === 'max') {
        s.max = num
        if (s.min >= s.max) s.min = s.max - s.step
      } else if (campo === 'step' && num > 0) {
        s.step = num
      }

      if (nuevoValorMatriz < s.min) nuevoValorMatriz = s.min
      if (nuevoValorMatriz > s.max) nuevoValorMatriz = s.max

      copia[i] = s
      return copia
    })

    if (nuevoValorMatriz !== m[i]) {
      const nueva = [...m]
      nueva[i] = nuevoValorMatriz
      setM(nueva)

      const nuevosTextos = [...textos]
      nuevosTextos[i] = String(nuevoValorMatriz)
      setTextos(nuevosTextos)
    }
  }

  const aplicarRangoATodos = (min, max, step) => {
    if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(step)) return
    if (min >= max || step <= 0) return

    setSliders(m.map(() => ({ min, max, step, custom: true })))

    const nueva = m.map((v) => Math.max(min, Math.min(max, v)))
    setM(nueva)
    setTextos(nueva.map(String))
  }

  const autoajustarSliders = () => {
    setSliders(m.map((v) => ({ ...calcularRangoCoherente(v), custom: false })))
  }

  return {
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
  }
}

function InputNumero({ value, onChange, ariaLabel, style }) {
  const [texto, setTexto] = useState(String(value))
  const [enfocado, setEnfocado] = useState(false)

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      value={enfocado ? texto : String(value)}
      onFocus={() => {
        setTexto(String(value))
        setEnfocado(true)
      }}
      onChange={(e) => {
        const raw = e.target.value
        setTexto(raw)
        const num = parseFloat(raw.replace(',', '.'))
        if (Number.isFinite(num)) onChange(num)
      }}
      onBlur={() => {
        setEnfocado(false)
        setTexto(String(value))
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      style={style}
    />
  )
}

const ESTILO_MINI_INPUT = {
  width: '58px',
  padding: '3px 5px',
  textAlign: 'center',
  fontFamily: 'monospace',
  fontSize: '12px',
  borderRadius: '4px',
  border: '1px solid #6b7280',
  background: 'transparent',
  color: 'inherit',
}

export default function EditorSliders({
  nombres,
  valores,
  sliders,
  columnas = 1,
  onCambiarSlider,
  onEditarSlider,
  onAplicarATodos,
  onAutoajustar,
}) {
  const [editando, setEditando] = useState(false)
  const [globalMin, setGlobalMin] = useState(-10)
  const [globalMax, setGlobalMax] = useState(10)
  const [globalStep, setGlobalStep] = useState(0.5)

  const hayModificados = sliders.some(
    (s) => s.custom || s.min !== -3 || s.max !== 3 || s.step !== 0.1
  )

  return (
    <div style={{ marginTop: '12px' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          marginBottom: '10px',
        }}
      >
        <span style={{ fontSize: '14px', opacity: 0.85 }}>Deslizadores</span>
        <div style={{ display: 'flex', gap: '8px' }}>
          {hayModificados && (
            <button type="button" onClick={onAutoajustar}>
              Autoajustar rangos
            </button>
          )}
          <button type="button" onClick={() => setEditando((v) => !v)}>
            {editando ? 'Listo' : 'Editar sliders'}
          </button>
        </div>
      </div>

      {editando && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '10px',
            padding: '10px 12px',
            marginBottom: '12px',
            borderRadius: '8px',
            border: '1px solid #6b7280',
            fontSize: '13px',
          }}
        >
          <strong>Aplicar a todos:</strong>
          <label style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            Mín
            <InputNumero
              value={globalMin}
              onChange={setGlobalMin}
              ariaLabel="Mínimo global"
              style={ESTILO_MINI_INPUT}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            Máx
            <InputNumero
              value={globalMax}
              onChange={setGlobalMax}
              ariaLabel="Máximo global"
              style={ESTILO_MINI_INPUT}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            Paso
            <InputNumero
              value={globalStep}
              onChange={setGlobalStep}
              ariaLabel="Paso global"
              style={ESTILO_MINI_INPUT}
            />
          </label>
          <button
            type="button"
            onClick={() => onAplicarATodos(globalMin, globalMax, globalStep)}
          >
            Aplicar
          </button>
        </div>
      )}

      <div className={columnas === 3 ? 'matriz3' : undefined}>
        {valores.map((valor, i) => {
          const s = sliders[i]
          const decimales = Math.min(
            3,
            Math.max(2, (String(s.step).split('.')[1] || '').length)
          )
          return (
            <div key={nombres[i]} className="control">
              <label style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                <span>
                  {nombres[i]} = {valor.toFixed(decimales)}
                </span>
                <span style={{ fontSize: '11px', opacity: 0.65, fontFamily: 'monospace' }}>
                  [{s.min}, {s.max}]
                </span>
              </label>

              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={Math.max(s.min, Math.min(s.max, valor))}
                onChange={(e) => onCambiarSlider(i, Number(e.target.value))}
              />

              {editando && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    marginTop: '6px',
                    fontSize: '12px',
                  }}
                >
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span>Mín</span>
                    <InputNumero
                      value={s.min}
                      onChange={(num) => onEditarSlider(i, 'min', num)}
                      ariaLabel={`Mínimo ${nombres[i]}`}
                      style={ESTILO_MINI_INPUT}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span>Máx</span>
                    <InputNumero
                      value={s.max}
                      onChange={(num) => onEditarSlider(i, 'max', num)}
                      ariaLabel={`Máximo ${nombres[i]}`}
                      style={ESTILO_MINI_INPUT}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span>Paso</span>
                    <InputNumero
                      value={s.step}
                      onChange={(num) => onEditarSlider(i, 'step', num)}
                      ariaLabel={`Paso ${nombres[i]}`}
                      style={ESTILO_MINI_INPUT}
                    />
                  </label>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}