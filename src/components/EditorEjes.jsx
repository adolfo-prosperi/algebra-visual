/* eslint-disable react-refresh/only-export-components */
import { useState } from 'react'

// Calcula un paso redondo para mostrar ~16 a 20 marcas por eje sin que se superpongan
export function pasoLimpio(span, maxMarcas = 20) {
  if (span <= 0) return 1
  const bruto = span / maxMarcas
  const mag = Math.pow(10, Math.floor(Math.log10(bruto)))
  const norm = bruto / mag

  let mult = 10
  if (norm <= 1) mult = 1
  else if (norm <= 2) mult = 2
  else if (norm <= 2.5) mult = 2.5
  else if (norm <= 5) mult = 5

  return Number((mult * mag).toPrecision(6))
}

// Genera los números que se dibujan sobre un eje entre [min, max] (excluyendo 0)
export function generarMarcas(min, max, maxMarcas = 20) {
  const span = max - min
  if (span <= 0) return []
  const paso = pasoLimpio(span, maxMarcas)
  const desde = Math.ceil(min / paso)
  const hasta = Math.floor(max / paso)

  const marcas = []
  for (let k = desde; k <= hasta; k++) {
    const val = Number((k * paso).toPrecision(6))
    if (Math.abs(val) > paso * 1e-6) {
      marcas.push(val)
    }
  }
  return marcas
}

function InputEje({ value, onChange, ariaLabel }) {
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
      style={{
        width: '64px',
        padding: '3px 6px',
        textAlign: 'center',
        fontFamily: 'monospace',
        fontSize: '12px',
        borderRadius: '4px',
        border: '1px solid #6b7280',
        background: 'transparent',
        color: 'inherit',
      }}
    />
  )
}

const COLORES_EJE = {
  x: '#ef4444',
  y: '#22c55e',
  z: '#3b82f6',
}

export default function EditorEjes({ ejes, onChangeEjes, onResetCamara }) {
  const [abierto, setAbierto] = useState(false)
  const nombres = Object.keys(ejes)

  const cambiarLimite = (eje, extremo, num) => {
    if (!Number.isFinite(num)) return
    const actual = ejes[eje]
    const nuevo = { ...actual, [extremo]: num }
    if (nuevo.min >= nuevo.max) {
      if (extremo === 'min') nuevo.max = num + 1
      else nuevo.min = num - 1
    }
    onChangeEjes({ ...ejes, [eje]: nuevo })
  }

  const aplicarSimetrico = (limite) => {
    const actualizado = {}
    for (const nombre of nombres) {
      actualizado[nombre] = { min: -limite, max: limite }
    }
    onChangeEjes(actualizado)
  }

  return (
    <div style={{ margin: '8px 0 12px' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <span style={{ fontSize: '13px', opacity: 0.85, fontFamily: 'monospace' }}>
          Ejes:{' '}
          {nombres
            .map((k) => `${k.toUpperCase()}[${ejes[k].min}, ${ejes[k].max}]`)
            .join(' · ')}
        </span>

        <div style={{ display: 'flex', gap: '8px' }}>
          {onResetCamara && (
            <button type="button" onClick={onResetCamara}>
              Centrar vista
            </button>
          )}
          <button type="button" onClick={() => setAbierto((v) => !v)}>
            {abierto ? 'Listo' : 'Editar ejes'}
          </button>
        </div>
      </div>

      {abierto && (
        <div
          style={{
            marginTop: '10px',
            padding: '10px 12px',
            borderRadius: '8px',
            border: '1px solid #6b7280',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            fontSize: '13px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            <strong>Rangos rápidos:</strong>
            {[10, 50, 100, 200].map((lim) => (
              <button
                key={lim}
                type="button"
                onClick={() => aplicarSimetrico(lim)}
              >
                ±{lim}
              </button>
            ))}
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '14px',
            }}
          >
            {nombres.map((nombre) => (
              <div
                key={nombre}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <strong
                  style={{
                    color: COLORES_EJE[nombre],
                    fontFamily: 'monospace',
                    minWidth: '42px',
                  }}
                >
                  Eje {nombre.toUpperCase()}:
                </strong>
                <span>de</span>
                <InputEje
                  value={ejes[nombre].min}
                  onChange={(num) => cambiarLimite(nombre, 'min', num)}
                  ariaLabel={`Mínimo eje ${nombre}`}
                />
                <span>a</span>
                <InputEje
                  value={ejes[nombre].max}
                  onChange={(num) => cambiarLimite(nombre, 'max', num)}
                  ariaLabel={`Máximo eje ${nombre}`}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}