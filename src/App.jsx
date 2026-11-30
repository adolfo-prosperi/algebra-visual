import { useState } from 'react'
import LinearTransform from './modules/LinearTransform'
import Transform3D from './modules/Transform3D'
import Calculus1D from './modules/Calculus1D'

const ESTILO_TARJETA = {
  flex: '1 1 300px',
  maxWidth: '400px',
  padding: '26px 24px',
  borderRadius: '16px',
  border: '1px solid rgba(148, 163, 184, 0.35)',
  background: 'rgba(148, 163, 184, 0.06)',
  color: 'inherit',
  textAlign: 'left',
  cursor: 'pointer',
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
}

export default function App() {
  const [seccion, setSeccion] = useState('inicio')
  const [dimAlgebra, setDimAlgebra] = useState('2d')

  if (seccion === 'inicio') {
    return (
      <main
        style={{
          maxWidth: '920px',
          margin: '0 auto',
          padding: '56px 20px',
          textAlign: 'center',
        }}
      >
        <h1 style={{ fontSize: '2.2rem', marginBottom: '10px' }}>
          Matemática Visual
        </h1>
        <p style={{ opacity: 0.8, marginBottom: '40px', fontSize: '16px' }}>
          Explora conceptos de Álgebra Lineal y Cálculo de forma interactiva:
        </p>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: '22px',
          }}
        >
          <button
            type="button"
            onClick={() => setSeccion('algebra')}
            style={ESTILO_TARJETA}
          >
            <span
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '12px',
                background: 'rgba(56, 189, 248, 0.15)',
                color: '#38bdf8',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '24px',
              }}
            >
              ⊞
            </span>
            <strong style={{ fontSize: '20px', color: '#38bdf8' }}>
              Álgebra Lineal
            </strong>
            <span style={{ fontSize: '14px', opacity: 0.85, lineHeight: 1.55 }}>
              Transformaciones lineales en 2D y 3D, deformación del espacio,
              matrices editables, determinante, autovalores y autovectores.
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSeccion('calculo')}
            style={ESTILO_TARJETA}
          >
            <span
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '12px',
                background: 'rgba(168, 85, 247, 0.15)',
                color: '#a855f7',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '24px',
              }}
            >
              ∫
            </span>
            <strong style={{ fontSize: '20px', color: '#a855f7' }}>
              Cálculo
            </strong>
            <span style={{ fontSize: '14px', opacity: 0.85, lineHeight: 1.55 }}>
              Cálculo de una variable: gráficas de f(x), dominio e imagen,
              límites, asíntotas, derivadas, monotonía, concavidad, integrales y Taylor.
            </span>
          </button>
        </div>
      </main>
    )
  }

  return (
    <main
      style={{
        maxWidth: seccion === 'calculo' ? '1440px' : '1040px',
        margin: '0 auto',
        padding: '16px 20px 48px',
      }}
    >
      <nav
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          paddingBottom: '14px',
          marginBottom: '18px',
          borderBottom: '1px solid rgba(148, 163, 184, 0.25)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button type="button" onClick={() => setSeccion('inicio')}>
            ← Inicio
          </button>
          <button
            type="button"
            onClick={() => setSeccion('algebra')}
            style={{
              borderColor: seccion === 'algebra' ? '#38bdf8' : undefined,
              background:
                seccion === 'algebra' ? 'rgba(56, 189, 248, 0.14)' : undefined,
              fontWeight: seccion === 'algebra' ? 'bold' : undefined,
            }}
          >
            Álgebra Lineal
          </button>
          <button
            type="button"
            onClick={() => setSeccion('calculo')}
            style={{
              borderColor: seccion === 'calculo' ? '#a855f7' : undefined,
              background:
                seccion === 'calculo' ? 'rgba(168, 85, 247, 0.14)' : undefined,
              fontWeight: seccion === 'calculo' ? 'bold' : undefined,
            }}
          >
            Cálculo
          </button>
        </div>

        {seccion === 'algebra' && (
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setDimAlgebra('2d')}
              style={{
                borderColor: dimAlgebra === '2d' ? '#38bdf8' : undefined,
                background:
                  dimAlgebra === '2d' ? 'rgba(56, 189, 248, 0.14)' : undefined,
                fontWeight: dimAlgebra === '2d' ? 'bold' : undefined,
              }}
            >
              Matriz 2×2 (2D)
            </button>
            <button
              type="button"
              onClick={() => setDimAlgebra('3d')}
              style={{
                borderColor: dimAlgebra === '3d' ? '#38bdf8' : undefined,
                background:
                  dimAlgebra === '3d' ? 'rgba(56, 189, 248, 0.14)' : undefined,
                fontWeight: dimAlgebra === '3d' ? 'bold' : undefined,
              }}
            >
              Matriz 3×3 (3D)
            </button>
          </div>
        )}
      </nav>

      {seccion === 'algebra' ? (
        dimAlgebra === '2d' ? (
          <LinearTransform />
        ) : (
          <Transform3D />
        )
      ) : (
        <Calculus1D />
      )}
    </main>
  )
}