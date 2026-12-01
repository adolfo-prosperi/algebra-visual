import { Component, useState, useMemo, useRef, useEffect, useCallback } from 'react'
import {
  Mafs,
  Coordinates,
  Plot,
  Line,
  Point,
  Polygon,
  Text,
  usePaneContext,
} from 'mafs'
import { parse, derivative, complex, simplify } from 'mathjs'
import Formula from '../components/Formula'
import { pasoLimpio } from '../components/EditorEjes'
import {
  calcularRangoCoherente,
  useEstadoPersistente,
} from '../components/EditorSliders'
import 'mafs/core.css'
import 'mafs/font.css'

class GraficoErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false })
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            height: 470,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '12px',
            borderRadius: '14px',
            border: '1px solid #ef4444',
            padding: '20px',
            textAlign: 'center',
          }}
        >
          <p style={{ margin: 0 }}>
            Ocurrió un problema al dibujar esta expresión en el rango actual.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
          >
            Reintentar gráfico
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

function mcd(a, b) {
  let x = Math.abs(a)
  let y = Math.abs(b)
  while (y) {
    const t = y
    y = x % y
    x = t
  }
  return x || 1
}

function ajustarValorSimple(n, tolerancia = 1e-4, incluirPi = false) {
  for (let q = 1; q <= 64; q++) {
    const p = Math.round(n * q)
    if (Math.abs(n - p / q) < tolerancia) return p / q
  }
  if (incluirPi) {
    for (let q = 1; q <= 24; q++) {
      const p = Math.round((n * q) / Math.PI)
      if (p !== 0 && Math.abs(n - (p * Math.PI) / q) < tolerancia) {
        return (p * Math.PI) / q
      }
    }
  }
  return n
}

function formatearExactoBase(n, { preferirDecimal = false } = {}) {
  if (!Number.isFinite(n)) {
    return n > 0
      ? { texto: '+∞', tex: '+\\infty' }
      : n < 0
        ? { texto: '-∞', tex: '-\\infty' }
        : { texto: 'Indefinido', tex: '\\text{Indefinido}' }
  }

  if (Math.abs(n) < 1e-11) {
    return { texto: '0', tex: '0' }
  }

  const tol = 1e-5

  // 1. Enteros exactos
  const entero = Math.round(n)
  if (Math.abs(n - entero) < tol) {
    const s = String(entero)
    return { texto: s, tex: s }
  }

  // 2. Múltiplos y fracciones de radicales con π
  const radicalesPi = [
    { valor: Math.sqrt(Math.PI), texto: '√π', tex: '\\sqrt{\\pi}' },
    { valor: Math.sqrt(2 * Math.PI), texto: '√(2π)', tex: '\\sqrt{2\\pi}' },
    {
      valor: Math.sqrt(Math.PI / 2),
      texto: '√(π/2)',
      tex: '\\sqrt{\\frac{\\pi}{2}}',
    },
  ]
  for (const radical of radicalesPi) {
    for (let q = 1; q <= 100; q++) {
      const p = Math.round((n * q) / radical.valor)
      if (p === 0 || Math.abs(n - (p * radical.valor) / q) >= tol) continue
      const g = mcd(p, q)
      const ps = p / g
      const qs = q / g
      const signo = ps < 0 ? '-' : ''
      const absP = Math.abs(ps)
      const numTxt = absP === 1 ? radical.texto : `${absP}${radical.texto}`
      const numTex = absP === 1 ? radical.tex : `${absP}${radical.tex}`
      if (qs === 1) return { texto: `${signo}${numTxt}`, tex: `${signo}${numTex}` }
      return {
        texto: `${signo}${numTxt}/${qs}`,
        tex: `${signo}\\frac{${numTex}}{${qs}}`,
      }
    }
  }

  // 3. Múltiplos y fracciones de π²
  const ratioPi2 = n / (Math.PI * Math.PI)
  for (let q = 1; q <= 100; q++) {
    const p = Math.round(ratioPi2 * q)
    if (p === 0 || Math.abs(n - (p * Math.PI * Math.PI) / q) >= tol) continue
    const g = mcd(p, q)
    const ps = p / g
    const qs = q / g
    const signo = ps < 0 ? '-' : ''
    const absP = Math.abs(ps)
    const numTxt = absP === 1 ? 'π²' : `${absP}π²`
    const numTex = absP === 1 ? '\\pi^2' : `${absP}\\pi^2`
    if (qs === 1) return { texto: `${signo}${numTxt}`, tex: `${signo}${numTex}` }
    return {
      texto: `${signo}${numTxt}/${qs}`,
      tex: `${signo}\\frac{${numTex}}{${qs}}`,
    }
  }

  // 4. Múltiplos y fracciones de π
  const ratioPi = n / Math.PI
  for (let q = 1; q <= 100; q++) {
    const p = Math.round(ratioPi * q)
    if (p !== 0 && Math.abs(p) <= 128 && Math.abs(ratioPi - p / q) < tol) {
      const g = mcd(p, q)
      const ps = p / g
      const qs = q / g
      const signo = ps < 0 ? '-' : ''
      const absP = Math.abs(ps)
      const numTxt = absP === 1 ? 'π' : `${absP}π`
      const numTex = absP === 1 ? '\\pi' : `${absP}\\pi`
      if (qs === 1) {
        return { texto: `${signo}${numTxt}`, tex: `${signo}${numTex}` }
      }
      return {
        texto: `${signo}${numTxt}/${qs}`,
        tex: `${signo}\\frac{${numTex}}{${qs}}`,
      }
    }
  }

  // 5. Múltiplos y fracciones de e
  const ratioE = n / Math.E
  for (let q = 1; q <= 100; q++) {
    const p = Math.round(ratioE * q)
    if (p !== 0 && Math.abs(p) <= 12 && Math.abs(ratioE - p / q) < tol) {
      const g = mcd(p, q)
      const ps = p / g
      const qs = q / g
      const signo = ps < 0 ? '-' : ''
      const absP = Math.abs(ps)
      const num = absP === 1 ? 'e' : `${absP}e`
      if (qs === 1) return { texto: `${signo}${num}`, tex: `${signo}${num}` }
      return { texto: `${signo}${num}/${qs}`, tex: `${signo}\\frac{${num}}{${qs}}` }
    }
  }

  // 6. Radicales cuadráticos p·√d / q
  for (let d = 2; d <= 100; d++) {
    if (Number.isInteger(Math.sqrt(d))) continue
    const r = Math.sqrt(d)
    const ratio = n / r
    for (let q = 1; q <= 100; q++) {
      const p = Math.round(ratio * q)
      if (p !== 0 && Math.abs(p) <= 12 && Math.abs(ratio - p / q) < tol) {
        const g = mcd(p, q)
        const ps = p / g
        const qs = q / g
        const signo = ps < 0 ? '-' : ''
        const absP = Math.abs(ps)
        const numTxt = absP === 1 ? `√${d}` : `${absP}√${d}`
        const numTex = absP === 1 ? `\\sqrt{${d}}` : `${absP}\\sqrt{${d}}`
        if (qs === 1) {
          return { texto: `${signo}${numTxt}`, tex: `${signo}${numTex}` }
        }
        return {
          texto: `${signo}${numTxt}/${qs}`,
          tex: `${signo}\\frac{${numTex}}{${qs}}`,
        }
      }
    }
  }

  // 7. Irracionales cuadráticos (a ± √d) / q
  for (let d = 2; d <= 100; d++) {
    if (Number.isInteger(Math.sqrt(d))) continue
    const r = Math.sqrt(d)
    for (let q = 1; q <= 100; q++) {
      for (const s of [1, -1]) {
        const aEst = n * q - s * r
        const a = Math.round(aEst)
        if (a !== 0 && Math.abs(a) <= 10 && Math.abs(aEst - a) < tol) {
          const op = s > 0 ? '+' : '-'
          if (q === 1) {
            return {
              texto: `${a} ${op} √${d}`,
              tex: `${a} ${op} \\sqrt{${d}}`,
            }
          }
          return {
            texto: `(${a} ${op} √${d})/${q}`,
            tex: `\\frac{${a} ${op} \\sqrt{${d}}}{${q}}`,
          }
        }
      }
    }
  }

  // 8. Raíces cúbicas ±∛d
  for (let d = 2; d <= 100; d++) {
    if (Number.isInteger(Math.cbrt(d))) continue
    const c = Math.cbrt(d)
    if (Math.abs(Math.abs(n) - c) < tol) {
      const signo = n < 0 ? '-' : ''
      return {
        texto: `${signo}∛${d}`,
        tex: `${signo}\\sqrt[3]{${d}}`,
      }
    }
  }

  // 9. Logaritmos naturales exactos ±ln(k)
  for (let k = 2; k <= 30; k++) {
    const lk = Math.log(k)
    if (Math.abs(Math.abs(n) - lk) < tol) {
      const signo = n < 0 ? '-' : ''
      return {
        texto: `${signo}ln(${k})`,
        tex: `${signo}\\ln(${k})`,
      }
    }
  }

  // 10. Fracciones exactas p/q
  if (!preferirDecimal) {
    for (let q = 2; q <= 100; q++) {
      const p = Math.round(n * q)
      if (p !== 0 && Math.abs(n - p / q) < tol) {
        const g = mcd(p, q)
        const ps = p / g
        const qs = q / g
        if (qs === 1) {
          const s = String(ps)
          return { texto: s, tex: s }
        }
        const signo = ps < 0 ? '-' : ''
        return {
          texto: `${signo}${Math.abs(ps)}/${qs}`,
          tex: `${signo}\\frac{${Math.abs(ps)}}{${qs}}`,
        }
      }
    }
  }

  // 11. Decimal limpio
  const str = Number(n.toFixed(4)).toFixed(4).replace(/\.?0+$/, '')
  return { texto: str, tex: str }
}

function formatearMultiploSimbolico(
  n,
  valor,
  texto,
  tex,
  denominadorMaximo = 100,
  numeradorMaximo = Infinity
) {
  if (!Number.isFinite(n) || !Number.isFinite(valor) || valor === 0) return null
  const ratio = n / valor
  for (let q = 1; q <= denominadorMaximo; q++) {
    const p = Math.round(ratio * q)
    if (
      p === 0 ||
      Math.abs(p) > numeradorMaximo ||
      Math.abs(n - (p * valor) / q) >= 1e-5
    ) continue
    const divisor = mcd(p, q)
    const numerador = p / divisor
    const denominador = q / divisor
    const signo = numerador < 0 ? '-' : ''
    const absP = Math.abs(numerador)
    const simboloTexto = absP === 1 ? texto : `${absP}${texto}`
    const simboloTex = absP === 1 ? tex : `${absP}${tex}`
    if (denominador === 1) {
      return {
        texto: `${signo}${simboloTexto}`,
        tex: `${signo}${simboloTex}`,
        exacto: true,
      }
    }
    return {
      texto: `${signo}${simboloTexto}/${denominador}`,
      tex: `${signo}\\frac{${simboloTex}}{${denominador}}`,
      exacto: true,
    }
  }
  return null
}

function formatearExacto(n, opciones = {}) {
  if (!Number.isFinite(n)) {
    const formato = formatearExactoBase(n, opciones)
    return { ...formato, exacto: false }
  }

  for (let q = 1; q <= 100; q++) {
    const p = Math.round(n * q)
    if (Math.abs(n - p / q) >= 1e-5) continue
    const divisor = mcd(p, q)
    const numerador = p / divisor
    const denominador = q / divisor
    if (denominador === 1) {
      const entero = String(numerador)
      return { texto: entero, tex: entero, exacto: true }
    }
    const signo = numerador < 0 ? '-' : ''
    return {
      texto: `${signo}${Math.abs(numerador)}/${denominador}`,
      tex: `${signo}\\frac{${Math.abs(numerador)}}{${denominador}}`,
      exacto: true,
    }
  }

  const simbolos = [
    { valor: Math.PI, texto: 'π', tex: '\\pi' },
    { valor: Math.PI ** 2, texto: 'π²', tex: '\\pi^2' },
    { valor: Math.sqrt(Math.PI), texto: '√π', tex: '\\sqrt{\\pi}' },
    { valor: Math.sqrt(2 * Math.PI), texto: '√(2π)', tex: '\\sqrt{2\\pi}' },
    {
      valor: Math.sqrt(Math.PI / 2),
      texto: '√(π/2)',
      tex: '\\sqrt{\\frac{\\pi}{2}}',
    },
    { valor: Math.E, texto: 'e', tex: 'e' },
    { valor: 1 / Math.E, texto: '1/e', tex: '\\frac{1}{e}' },
    { valor: 1 / (Math.E ** 2), texto: '1/e²', tex: '\\frac{1}{e^2}' },
  ]
  for (const simbolo of simbolos) {
    const formato = formatearMultiploSimbolico(
      n,
      simbolo.valor,
      simbolo.texto,
      simbolo.tex
    )
    if (formato) return formato
  }

  for (let d = 2; d <= 100; d++) {
    if (Number.isInteger(Math.sqrt(d))) continue
    const radical = Math.sqrt(d)
    const formato = formatearMultiploSimbolico(
      n,
      radical,
      `√${d}`,
      `\\sqrt{${d}}`
    )
    if (formato) return formato
  }

  for (let k = 2; k <= 30; k++) {
    const logaritmo = Math.log(k)
    if (Math.abs(n / logaritmo) > 20) continue
    const formato = formatearMultiploSimbolico(
      n,
      logaritmo,
      `ln(${k})`,
      `\\ln(${k})`,
      20,
      20
    )
    if (formato) return formato
  }

  for (let p = 1; p <= 20; p++) {
    for (let q = 1; q <= 20; q++) {
      const logaritmo = Math.log(p / q)
      if (!Number.isFinite(logaritmo) || logaritmo === 0) continue
      if (Math.abs(n - logaritmo) < 1e-5) {
        const divisor = mcd(p, q)
        const numerador = p / divisor
        const denominador = q / divisor
        return {
          texto: `ln(${numerador}/${denominador})`,
          tex: `\\ln\\left(\\frac{${numerador}}{${denominador}}\\right)`,
          exacto: true,
        }
      }
    }
  }

  const valoresArcoseno = [
    [-1, -Math.PI / 2],
    [-Math.sqrt(3) / 2, -Math.PI / 3],
    [-Math.SQRT1_2, -Math.PI / 4],
    [-0.5, -Math.PI / 6],
    [0, 0],
    [0.5, Math.PI / 6],
    [Math.SQRT1_2, Math.PI / 4],
    [Math.sqrt(3) / 2, Math.PI / 3],
    [1, Math.PI / 2],
  ]
  const valoresArctangente = [
    [-Math.sqrt(3), -Math.PI / 3],
    [-1, -Math.PI / 4],
    [-1 / Math.sqrt(3), -Math.PI / 6],
    [-0.5, Math.atan(-0.5)],
    [0, 0],
    [0.5, Math.atan(0.5)],
    [2, Math.atan(2)],
    [1 / Math.sqrt(3), Math.PI / 6],
    [1, Math.PI / 4],
    [Math.sqrt(3), Math.PI / 3],
  ]
  for (const [nombre, valores] of [
    ['\\arcsin', valoresArcoseno],
    ['\\arccos', valoresArcoseno.map(([x, y]) => [x, Math.PI / 2 - y])],
    ['\\arctan', valoresArctangente],
  ]) {
    for (const [argumento, valor] of valores) {
      const absArgumento = Math.abs(argumento)
      const signoArgumento = argumento < 0 ? '-' : ''
      const texArgumento =
        argumento === 0
          ? '0'
          : absArgumento === 1 || Number.isInteger(absArgumento)
            ? String(argumento)
            : absArgumento === Math.SQRT1_2
              ? `${signoArgumento}\\frac{\\sqrt{2}}{2}`
              : absArgumento === Math.sqrt(3) / 2
                ? `${signoArgumento}\\frac{\\sqrt{3}}{2}`
                : absArgumento === 1 / Math.sqrt(3)
                  ? `${signoArgumento}\\frac{1}{\\sqrt{3}}`
                  : Number.isInteger(absArgumento * 2)
                    ? `${signoArgumento}\\frac{${Math.round(absArgumento * 2)}}{2}`
                    : `\\frac{1}{\\sqrt{2}}`
      const candidato = `${nombre}\\left(${texArgumento}\\right)`
      const nombreFuncion =
        nombre === '\\arcsin' ? 'asin' : nombre === '\\arccos' ? 'acos' : 'atan'
      const argumentoTexto =
        absArgumento === Math.SQRT1_2
          ? `${signoArgumento}sqrt(2)/2`
          : absArgumento === Math.sqrt(3) / 2
            ? `${signoArgumento}sqrt(3)/2`
            : absArgumento === 1 / Math.sqrt(3)
              ? `${signoArgumento}1/sqrt(3)`
              : String(argumento)
      const formato = formatearMultiploSimbolico(
        n,
        valor,
        `${nombreFuncion}(${argumentoTexto})`,
        candidato
      )
      if (formato) return formato
    }
  }

  const formatoBase = formatearExactoBase(n, opciones)
  const esNumerico = /^[-+]?\d+(?:\.\d+)?(?:e[-+]?\d+)?$/i.test(formatoBase.tex)
  return { ...formatoBase, exacto: !esNumerico }
}

function operadorIgualdad(...formatos) {
  return formatos.every((formato) => formato?.exacto !== false) ? '=' : '\\approx'
}

function formatearPeriodoKTex(periodo) {
  if (Math.abs(periodo - 2 * Math.PI) < 1e-5) return '2k\\pi'
  if (Math.abs(periodo - Math.PI) < 1e-5) return 'k\\pi'
  for (let q = 1; q <= 100; q++) {
    const p = Math.round((periodo * q) / Math.PI)
    if (p <= 0 || Math.abs(periodo - (p * Math.PI) / q) >= 1e-5) continue
    const divisor = mcd(p, q)
    const numerador = p / divisor
    const denominador = q / divisor
    if (denominador === 1) return `${numerador}k\\pi`
    if (numerador === 1) return `\\frac{k\\pi}{${denominador}}`
    return `\\frac{${numerador}k\\pi}{${denominador}}`
  }
  const formato = formatearExacto(periodo)
  return `${formato.tex}k`
}

function textoFormatoAMathjs(texto) {
  return texto
    .replace(/π/g, 'pi')
    .replace(/√pi/g, 'sqrt(pi)')
    .replace(/√\(([^)]+)\)/g, 'sqrt($1)')
    .replace(/√(\d+)/g, 'sqrt($1)')
    .replace(/∛(\d+)/g, 'cbrt($1)')
    .replace(/ln\(([^)]+)\)/g, 'log($1)')
}

function formatoSimbolicoEvaluacion(expresion, xFormato, valor) {
  if (!expresion || !Number.isFinite(valor) || !xFormato?.exacto) return null
  try {
    const sustitucion = parse(textoFormatoAMathjs(xFormato.texto))
    const nodo = parse(expresion).transform((actual) =>
      actual.isSymbolNode && actual.name === 'x'
        ? sustitucion.cloneDeep()
        : actual
    )
    const tieneFuncion = nodo.filter((actual) => actual.isFunctionNode).length > 0
    const simbolico = tieneFuncion ? nodo.toTex() : simplify(nodo).toTex()
    const texLimpio = simbolico.replace(
      /(?<![A-Za-z\\])\d+\.\d+/g,
      (decimal) => formatearExacto(Number(decimal)).tex
    )
    if (!texLimpio || /^[-+]?\d+(?:\.\d+)?$/.test(texLimpio)) return null
    return texLimpio
  } catch {
    return null
  }
}

function formatearEvaluacionTex(simbolo, expresion, xFormato, valor) {
  const valorFormato = formatearExacto(valor)
  const argumento = `${simbolo}\\left(${xFormato.tex}\\right)`
  const simbolico = formatoSimbolicoEvaluacion(expresion, xFormato, valor)
  if (simbolico) {
    return `${argumento} ${operadorIgualdad(xFormato)} ${simbolico} ${operadorIgualdad(valorFormato)} ${valorFormato.tex}`
  }
  return `${argumento} ${operadorIgualdad(xFormato, valorFormato)} ${valorFormato.tex}`
}

function operadorResultadoIntegral(resultado) {
  if (resultado?.divergente) return '='
  return operadorIgualdad(formatearExacto(resultado?.valor))
}

function normalizarExpresion(raw) {
  return raw
    .replace(/π/g, 'pi')
    .replace(/√\(/g, 'sqrt(')
    .replace(/∛\(/g, 'cbrt(')
    .replace(/\barcsen\b/gi, 'asin')
    .replace(/\barccos\b/gi, 'acos')
    .replace(/\barctg\b/gi, 'atan')
    .replace(/\bsen\b/gi, 'sin')
    .replace(/\btg\b/gi, 'tan')
    .replace(/\bln\b/gi, 'log')
    .replace(/\braiz\b/gi, 'sqrt')
    // (2) -> 2, (x) -> x  (evita ParenthesisNode raros en derivative())
    .replace(/(?<![A-Za-z0-9_.])\(\s*(\d+(?:\.\d+)?|x|pi|e)\s*\)/g, '$1')
    // x(...) / pi(...) / e(...) -> multiplicación implícita
    .replace(/\b(x|pi|e)\s*\(/g, '$1*(')
}

const SIN_ANALISIS = { error: true }

function compilarExpresion(expr) {
  const limpia = normalizarExpresion(expr.trim())
  if (!limpia) return { resultado: null, estado: 'vacia' }

  try {
    const nodo = parse(limpia)
    const comp = nodo.compile()
    comp.evaluate({ x: 1.2345 })

    let compD1 = null
    let texD1 = ''
    let compD2 = null
    let texD2 = ''

    try {
      const nodoD1 = derivative(nodo, 'x')
      compD1 = nodoD1.compile()
      texD1 = nodoD1.toTex()

      const nodoD2 = derivative(nodoD1, 'x')
      compD2 = nodoD2.compile()
      texD2 = nodoD2.toTex()
    } catch {
      // Fallback numérico
    }

    return {
      resultado: { error: false, comp, compD1, texD1, compD2, texD2 },
      estado: 'valida',
    }
  } catch {
    return { resultado: null, estado: 'incompleta' }
  }
}

function factorial(n) {
  let res = 1
  for (let i = 2; i <= n; i++) res *= i
  return res
}

function simpsonCompuesto(fn, a, b, muestras = 600) {
  const n = Math.max(2, muestras % 2 === 0 ? muestras : muestras + 1)
  const h = (b - a) / n
  let suma = 0
  for (let i = 0; i <= n; i++) {
    const valor = fn(a + i * h)
    if (!Number.isFinite(valor)) return NaN
    suma += (i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2) * valor
  }
  return (h / 3) * suma
}

function texResultadoIntegral(resultado) {
  if (resultado?.divergente) {
    if (resultado.infinito > 0) return '+\\infty'
    if (resultado.infinito < 0) return '-\\infty'
    return '\\text{Divergente}'
  }
  return formatearExacto(resultado?.valor).tex
}

function integrarColaImpropia(fn, extremo, direccion, cortesX = [], completa = false) {
  let total = 0
  const aportes = []
  let limite = 0
  let pequenosSeguidos = 0

  const tDesdeU = (u) =>
    completa
      ? (2 * u) / (Math.sqrt(1 + 4 * u * u) + 1)
      : u / (1 + u)
  const xDesdeT = (t) =>
    completa
      ? direccion * (t / (1 - t * t))
      : extremo + direccion * (t / (1 - t))
  const jacobiano = (t) =>
    completa
      ? (1 + t * t) / Math.pow(1 - t * t, 2)
      : 1 / Math.pow(1 - t, 2)

  const cortesU = cortesX
    .map((x) => (completa ? Math.abs(x) : (x - extremo) * direccion))
    .filter((u) => u > 1e-10 && Number.isFinite(u))
    .sort((a, b) => a - b)

  for (let iteracion = 0; iteracion < 32; iteracion++) {
    const siguienteLimite = limite === 0 ? 1 : limite * 2
    const cortes = [
      limite,
      ...cortesU.filter((u) => u > limite && u < siguienteLimite),
      siguienteLimite,
    ]
    let aporte = 0
    for (let i = 0; i < cortes.length - 1; i++) {
      const u0 = cortes[i]
      const u1 = cortes[i + 1]
      const t0 = tDesdeU(u0)
      const t1 = tDesdeU(u1)
      let n = Math.min(8192, Math.max(64, Math.ceil((u1 - u0) * 8)))
      if (n % 2 !== 0) n++
      const parcial = simpsonCompuesto(
        (t) => {
          const valor = fn(xDesdeT(t))
          return Number.isFinite(valor) ? valor * jacobiano(t) : NaN
        },
        t0,
        t1,
        n
      )
      if (!Number.isFinite(parcial)) {
        return { valor: NaN, divergente: true, infinito: null }
      }
      aporte += parcial
    }

    total += aporte
    if (!Number.isFinite(total)) {
      return { valor: NaN, divergente: true, infinito: null }
    }
    if (Math.abs(total) > 1e6) {
      return {
        valor: total > 0 ? Infinity : -Infinity,
        divergente: true,
        infinito: Math.sign(total),
      }
    }

    aportes.push(aporte)
    if (Math.abs(aporte) < 1e-9 * Math.max(1, Math.abs(total))) pequenosSeguidos++
    else pequenosSeguidos = 0
    if (pequenosSeguidos >= 6) {
      return { valor: total, divergente: false, infinito: null }
    }

    if (aportes.length >= 8) {
      const ultimos = aportes.slice(-8)
      const magnitudes = ultimos.map(Math.abs)
      const positivos = ultimos.some((valor) => valor > 1e-8)
      const negativos = ultimos.some((valor) => valor < -1e-8)
      const escalaInicial = Math.max(...magnitudes.slice(0, 4))
      const escalaFinal = Math.max(...magnitudes.slice(4))

      if (
        positivos &&
        negativos &&
        escalaFinal > 1e-4 &&
        escalaFinal > escalaInicial * 0.2
      ) {
        return { valor: NaN, divergente: true, infinito: null }
      }

      if (!positivos || !negativos) {
        const ratios = aportes.slice(-5).slice(1).map((valor, indice) => {
          const previo = aportes[aportes.length - 5 + indice]
          return Math.abs(previo) > 1e-14 ? Math.abs(valor / previo) : NaN
        })
        if (ratios.every(Number.isFinite)) {
          const q = ratios.reduce((suma, ratio) => suma + ratio, 0) / ratios.length
          const estables = ratios.every((ratio) => Math.abs(ratio - q) < 1e-3)
          if (estables && q >= 0.9999) {
            return {
              valor: total > 0 ? Infinity : -Infinity,
              divergente: true,
              infinito: Math.sign(total || aporte),
            }
          }
          if (estables && q >= 0 && q < 0.9999) {
            const cola = (aporte * q) / (1 - q)
            if (Number.isFinite(cola)) {
              return { valor: total + cola, divergente: false, infinito: null }
            }
          }
        }
      }
    }

    limite = siguienteLimite
  }

  return { valor: NaN, divergente: true, infinito: null }
}

function biseccion(fn, a, b, iter = 54) {
  let lo = a
  let hi = b
  let flo = fn(lo)
  for (let i = 0; i < iter; i++) {
    const mid = (lo + hi) / 2
    const fmid = fn(mid)
    if (!Number.isFinite(fmid)) return mid
    if (Math.abs(fmid) < 1e-15) return mid
    if (flo * fmid <= 0) {
      hi = mid
    } else {
      lo = mid
      flo = fmid
    }
  }
  return (lo + hi) / 2
}

function biseccionPredicado(pred, a, b, iter = 48) {
  let lo = a
  let hi = b
  const pLo = pred(lo)
  for (let i = 0; i < iter; i++) {
    const mid = (lo + hi) / 2
    if (pred(mid) === pLo) {
      lo = mid
    } else {
      hi = mid
    }
  }
  return (lo + hi) / 2
}

function construirMallaHibrida(xMin, xMax, muestrasTotales = 1200) {
  const puntos = new Set()
  const agregarMalla = (a, b, n) => {
    if (b <= a || n <= 0) return
    const dx = (b - a) / n
    for (let i = 0; i <= n; i++) {
      puntos.add(a + i * dx)
    }
  }

  agregarMalla(xMin, xMax, muestrasTotales)

  // Mayor densidad cerca del origen para funciones con detalles finos
  const focoMin = Math.max(xMin, -12)
  const focoMax = Math.min(xMax, 12)
  if (focoMax > focoMin) {
    agregarMalla(focoMin, focoMax, 600)
  }

  return Array.from(puntos).sort((a, b) => a - b)
}

function detectarCortesNoSuaves(fnDerivada, fnOriginal, xMin, xMax, muestras, excluir = []) {
  const xs = construirMallaHibrida(xMin, xMax, muestras)
  const ys = xs.map(fnDerivada)
  const dx = (xMax - xMin) / muestras
  const puntos = []
  const agregar = (x) => {
    const h = Math.max(dx * 0.25, 1e-6)
    if (
      x <= xMin ||
      x >= xMax ||
      excluir.some((r) => Math.abs(r - x) < Math.max(dx, 1e-4)) ||
      !Number.isFinite(fnOriginal(x - h)) ||
      !Number.isFinite(fnOriginal(x)) ||
      !Number.isFinite(fnOriginal(x + h)) ||
      puntos.some((p) => Math.abs(p - x) < Math.max(dx, 1e-4))
    ) {
      return
    }
    const valorIzq = fnOriginal(x - h)
    const valorDer = fnOriginal(x + h)
    if (
      Math.abs(valorIzq - valorDer) >
      Math.max(1e-3, 0.01 * Math.max(Math.abs(valorIzq), Math.abs(valorDer)))
    ) {
      return
    }
    puntos.push(ajustarValorSimple(x, 1e-5, true))
  }

  for (let i = 1; i < xs.length; i++) {
    const a = xs[i - 1]
    const b = xs[i]
    const ya = ys[i - 1]
    const yb = ys[i]
    if (Number.isFinite(ya) && Number.isFinite(yb) && ya * yb < 0) {
      let lo = a
      let hi = b
      const signoIzq = Math.sign(ya)
      for (let iter = 0; iter < 48; iter++) {
        const medio = (lo + hi) / 2
        const valor = fnDerivada(medio)
        if (!Number.isFinite(valor)) {
          hi = medio
        } else if (Math.sign(valor) === signoIzq) {
          lo = medio
        } else {
          hi = medio
        }
      }
      agregar((lo + hi) / 2)
    }
  }

  for (let i = 1; i < xs.length - 1; i++) {
    if (Number.isFinite(ys[i])) continue
    const izq = ys[i - 1]
    const der = ys[i + 1]
    if (Number.isFinite(izq) && Number.isFinite(der)) {
      agregar(xs[i])
    }
  }
  return puntos.sort((a, b) => a - b)
}

function calcularDominioContinuoFinito(fn, xMin, xMax, centro) {
  if (!(xMax > xMin)) return null
  const muestras = 1200
  const xs = Array.from(
    { length: muestras + 1 },
    (_, i) => xMin + ((xMax - xMin) * i) / muestras
  )
  const finitos = xs.map((x) => Number.isFinite(fn(x)))
  let indice = -1
  let distancia = Infinity
  for (let i = 0; i < xs.length; i++) {
    if (finitos[i] && Math.abs(xs[i] - centro) < distancia) {
      indice = i
      distancia = Math.abs(xs[i] - centro)
    }
  }
  if (indice < 0) return null

  let inicio = indice
  let fin = indice
  while (inicio > 0 && finitos[inicio - 1]) inicio--
  while (fin < muestras && finitos[fin + 1]) fin++
  let a = xs[inicio]
  let b = xs[fin]
  if (inicio > 0) {
    a = biseccionPredicado((x) => Number.isFinite(fn(x)), xs[inicio - 1], a)
  }
  if (fin < muestras) {
    b = biseccionPredicado((x) => Number.isFinite(fn(x)), b, xs[fin + 1])
  }
  return b > a ? [a, b] : null
}

function encontrarCeros(fn, xMin, xMax, muestras = 1200, excluirCercaDe = []) {
  const ceros = []
  const xs = construirMallaHibrida(xMin, xMax, muestras)
  const ys = xs.map((x) => fn(x))

  const cercaDeExcluido = (r) =>
    excluirCercaDe.some((v) => Math.abs(v - r) < 2e-3)

  const agregar = (r) => {
    const limpia = ajustarValorSimple(r, 1e-5, true)
    if (cercaDeExcluido(limpia)) return
    if (!ceros.some((z) => Math.abs(z - limpia) < 1e-4)) ceros.push(limpia)
  }
  const esCruceContinuo = (r) => {
    const valor = fn(r)
    const izq = fn(r - 1e-6)
    const der = fn(r + 1e-6)
    const izqLejano = fn(r - 1e-5)
    const derLejano = fn(r + 1e-5)
    return (
      Number.isFinite(valor) &&
      Number.isFinite(izq) &&
      Number.isFinite(der) &&
      Number.isFinite(izqLejano) &&
      Number.isFinite(derLejano) &&
      Math.abs(valor) < 1e-8 &&
      izq * der < 0 &&
      Math.abs(izq) < Math.abs(izqLejano) &&
      Math.abs(der) < Math.abs(derLejano)
    )
  }

  for (const extremo of [0, xs.length - 1]) {
    if (Math.abs(ys[extremo]) < 1e-11 && esCruceContinuo(xs[extremo])) {
      agregar(xs[extremo])
    }
  }

  // Raíces con cambio de signo
  for (let i = 1; i < xs.length; i++) {
    const prevY = ys[i - 1]
    const y = ys[i]
    if (!Number.isFinite(prevY) || !Number.isFinite(y)) continue

    if (Math.abs(y) < 1e-11 && esCruceContinuo(xs[i])) {
      agregar(xs[i])
    } else if (prevY * y < 0) {
      const raiz = biseccion(fn, xs[i - 1], xs[i])
      const saltoGrande = Math.abs(y - prevY) >= 50
      if (
        (!saltoGrande ||
          (Number.isFinite(fn(raiz)) && Math.abs(fn(raiz)) < 1e-6)) &&
        esCruceContinuo(raiz)
      ) {
        agregar(raiz)
      }
    }
  }

  // Raíces de multiplicidad par (tocan el eje sin cruzarlo): mínimos locales de |f| ≈ 0
  for (let i = 1; i < xs.length - 1; i++) {
    if (Number.isFinite(ys[i]) && Math.abs(ys[i]) < 1e-11) {
      if (esCruceContinuo(xs[i])) {
        agregar(xs[i])
      } else {
        const izq = fn(xs[i] - 1e-5)
        const der = fn(xs[i] + 1e-5)
        const unLadoValido =
          Number.isFinite(izq) !== Number.isFinite(der) &&
          Math.abs(Number.isFinite(izq) ? izq : der) < 1e-2
        if (unLadoValido) agregar(xs[i])
      }
    }

    const a = Math.abs(ys[i - 1])
    const b = Math.abs(ys[i])
    const c = Math.abs(ys[i + 1])
    if (![a, b, c].every(Number.isFinite)) continue

    if (b < a && b < c && ys[i - 1] * ys[i] >= 0 && ys[i] * ys[i + 1] >= 0) {
      let lo = xs[i - 1]
      let hi = xs[i + 1]
      for (let k = 0; k < 60; k++) {
        const m1 = lo + (hi - lo) / 3
        const m2 = hi - (hi - lo) / 3
        if (Math.abs(fn(m1)) < Math.abs(fn(m2))) hi = m2
        else lo = m1
      }
      const r = (lo + hi) / 2
      const valor = fn(r)
      const h = 1e-3
      const izq = fn(r - h)
      const der = fn(r + h)
      if (
        r > xMin &&
        r < xMax &&
        r - h >= xMin &&
        r + h <= xMax &&
        Number.isFinite(valor) &&
        Number.isFinite(izq) &&
        Number.isFinite(der) &&
        Math.abs(valor) < 1e-10 &&
        Math.abs(izq) >= Math.abs(valor) * 50 &&
        Math.abs(der) >= Math.abs(valor) * 50
      ) {
        agregar(r)
      }
    }
  }

  return ceros.sort((p, q) => p - q)
}

function detectarAsintotas(fn, xMin, xMax) {
  const verticales = []
  const horizontales = []
  const oblicuas = []

  const invFn = (x) => {
    const y = fn(x)
    return Number.isFinite(y) ? 1 / y : 0
  }

  const xs = construirMallaHibrida(xMin, xMax, 1400)
  const biseccionInversa = (a, b) => {
    let lo = a
    let hi = b
    let flo = invFn(lo)
    let fhi = invFn(hi)
    if (flo === 0) return lo
    if (fhi === 0) return hi
    for (let i = 0; i < 60; i++) {
      const medio = (lo + hi) / 2
      const fm = invFn(medio)
      if (!Number.isFinite(fm)) break
      if (fm === 0) return medio
      if (flo * fm < 0) {
        hi = medio
        fhi = fm
      } else {
        lo = medio
        flo = fm
      }
    }
    return Math.abs(flo) < Math.abs(fhi) ? lo : hi
  }
  const minimizarInversa = (a, b) => {
    let lo = a
    let hi = b
    for (let i = 0; i < 60; i++) {
      const m1 = lo + (hi - lo) / 3
      const m2 = hi - (hi - lo) / 3
      if (Math.abs(invFn(m1)) < Math.abs(invFn(m2))) hi = m2
      else lo = m1
    }
    return (lo + hi) / 2
  }
  const divergeLateralmente = (polo, direccion) => {
    let anterior = 0
    for (const h of [1e-3, 1e-5, 1e-8, 1e-12, 1e-16, 1e-18]) {
      const valor = fn(polo + direccion * h)
      if (!Number.isFinite(valor)) continue
      const magnitud = Math.abs(valor)
      if (magnitud > 20 && magnitud > anterior + 1) return true
      anterior = magnitud
    }
    return false
  }

  for (let i = 1; i < xs.length; i++) {
    const prevX = xs[i - 1]
    const x = xs[i]
    const prevInv = invFn(prevX)
    const inv = invFn(x)
    const yActual = fn(x)
    const yPrev = fn(prevX)

    if (Number.isFinite(yActual) !== Number.isFinite(yPrev)) {
      const fronteraSinAjustar = biseccionPredicado(
        (p) => Number.isFinite(fn(p)),
        prevX,
        x
      )
      const frontera = ajustarValorSimple(fronteraSinAjustar, 1e-4, true)
      if (
        divergeLateralmente(frontera, -1) ||
        divergeLateralmente(frontera, 1)
      ) {
        if (!verticales.some((v) => Math.abs(v - frontera) < 1e-3)) {
          verticales.push(frontera)
        }
      }
      continue
    }

    const poloEnMalla = !Number.isFinite(yActual)
      ? x
      : !Number.isFinite(yPrev)
        ? prevX
        : null
    const cruzaInversa = prevInv * inv < 0
    const poloPar =
      !cruzaInversa &&
      (Math.abs(yActual) > 15 || Math.abs(yPrev) > 15)
    if (
      cruzaInversa ||
      poloPar ||
      poloEnMalla !== null
    ) {
      const poloSinAjustar =
        poloEnMalla !== null
          ? poloEnMalla
          : cruzaInversa
            ? biseccionInversa(prevX, x)
            : minimizarInversa(prevX, x)
      const poloInterior =
        poloSinAjustar > prevX + (x - prevX) * 0.01 &&
        poloSinAjustar < x - (x - prevX) * 0.01
      if (
        poloPar &&
        poloEnMalla === null &&
        (!poloInterior || Math.abs(invFn(poloSinAjustar)) > 1e-6)
      ) {
        continue
      }
      const polo = ajustarValorSimple(poloSinAjustar, 1e-4, true)
      if (divergeLateralmente(polo, -1) || divergeLateralmente(polo, 1)) {
        if (!verticales.some((v) => Math.abs(v - polo) < 1e-3)) {
          verticales.push(polo)
        }
      }
    }
  }

  verticales.sort((a, b) => a - b)

  for (const signo of [1, -1]) {
    const x1 = signo * 1e6
    const x2 = signo * 1e8
    const y2 = fn(x1)
    const y3 = fn(x2)

    if (Number.isFinite(y2) && Number.isFinite(y3) && Math.abs(y3) < 1e6) {
      if (Math.abs(y3 - y2) < 1e-6) {
        const L = ajustarValorSimple(y3, 1e-4)
        if (!horizontales.some((h) => Math.abs(h.y - L) < 1e-3)) {
          horizontales.push({ y: L, lado: signo > 0 ? '+\\infty' : '-\\infty' })
        }
        continue
      }
    }

    if (Number.isFinite(y2) && Number.isFinite(y3)) {
      const m1 = y2 / x1
      const m2 = y3 / x2
      if (
        Number.isFinite(m2) &&
        Math.abs(m2) > 1e-4 &&
        Math.abs(m2) < 1e4 &&
        Math.abs(m2 - m1) < 1e-5
      ) {
        const b1 = y2 - m2 * x1
        const b2 = y3 - m2 * x2
        if (Number.isFinite(b2) && Math.abs(b2 - b1) < 1e-3 && Math.abs(b2) < 1e5) {
          const bLimpio = Math.abs(b2) < 1e-6 ? 0 : b2
          if (
            !oblicuas.some(
              (o) => Math.abs(o.m - m2) < 1e-3 && Math.abs(o.b - bLimpio) < 1e-2
            )
          ) {
            oblicuas.push({ m: m2, b: bLimpio, lado: signo > 0 ? '+\\infty' : '-\\infty' })
          }
        }
      }
    }
  }

  return { verticales, horizontales, oblicuas }
}

function analizarLimite(fn, a) {
  const pasos = [1e-1, 1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7]
  const izq = pasos.map((h) => fn(a - h)).filter(Number.isFinite)
  const der = pasos.map((h) => fn(a + h)).filter(Number.isFinite)

  const evaluarLado = (vals) => {
    if (vals.length < 3) return { tipo: 'indefinido', valor: NaN }
    const u = vals[vals.length - 1]
    const p = vals[vals.length - 2]
    const ap = vals[vals.length - 3]

    if (Math.abs(u) > 1e5 && Math.abs(u) > Math.abs(p) * 2) {
      return { tipo: u > 0 ? '+inf' : '-inf', valor: u > 0 ? Infinity : -Infinity }
    }
    if (Math.abs(u - p) < 1e-3 && Math.abs(p - ap) < 5e-2) {
      return { tipo: 'finito', valor: Math.abs(u) < 1e-7 ? 0 : u }
    }
    return { tipo: 'oscila', valor: NaN }
  }

  const limIzq = evaluarLado(izq)
  const limDer = evaluarLado(der)
  const fa = fn(a)

  let bilateral = { tipo: 'no_existe', valor: NaN }
  if (
    limIzq.tipo === 'finito' &&
    limDer.tipo === 'finito' &&
    Math.abs(limIzq.valor - limDer.valor) < 1e-3
  ) {
    bilateral = { tipo: 'finito', valor: (limIzq.valor + limDer.valor) / 2 }
  } else if (limIzq.tipo === limDer.tipo && (limIzq.tipo === '+inf' || limIzq.tipo === '-inf')) {
    bilateral = { tipo: limIzq.tipo, valor: limIzq.valor }
  }

  return { limIzq, limDer, bilateral, fa }
}

const formatearResultadoLimite = (res) => {
  if (res.tipo === 'finito') return formatearExacto(res.valor).tex
  if (res.tipo === '+inf') return '+\\infty'
  if (res.tipo === '-inf') return '-\\infty'
  return '\\nexists'
}

const operadorResultadoLimite = (res) =>
  res.tipo === 'finito'
    ? operadorIgualdad(formatearExacto(res.valor))
    : '='

function formatearIntervalosTex(intervalos, xMin, xMax, dominios = []) {
  if (intervalos.length === 0) return '\\emptyset'
  return intervalos
    .map(([a, b]) => {
      const dominio = dominios.find(
        (dom) => a >= dom.a - 1e-4 && b <= dom.b + 1e-4
      )
      const izq =
        Math.abs(a - xMin) < 1e-3 ||
        (dominio?.infIzq && Math.abs(a - dominio.a) < 1e-3)
          ? '-\\infty'
          : formatearExacto(a).tex
      const der =
        Math.abs(b - xMax) < 1e-3 ||
        (dominio?.infDer && Math.abs(b - dominio.b) < 1e-3)
          ? '+\\infty'
          : formatearExacto(b).tex
      return `\\left(${izq},\\, ${der}\\right)`
    })
    .join(' \\cup ')
}

function formatearDecimal(n) {
  if (!Number.isFinite(n)) return String(n)
  return Number(n.toPrecision(8)).toLocaleString('en-US', {
    useGrouping: false,
    maximumSignificantDigits: 8,
  })
}

function fusionarIntervalos(intervalos, tolerancia = 1e-5) {
  const ordenados = intervalos
    .map(([a, b]) => [Math.min(a, b), Math.max(a, b)])
    .sort((a, b) => a[0] - b[0])
  const fusionados = []
  for (const [a, b] of ordenados) {
    const anterior = fusionados[fusionados.length - 1]
    if (anterior && a < anterior[1] - tolerancia) {
      anterior[1] = Math.max(anterior[1], b)
    } else {
      fusionados.push([a, b])
    }
  }
  return fusionados
}

function refinarExtremoLocal(fn, a, b, buscarMax) {
  let lo = a
  let hi = b
  for (let k = 0; k < 45; k++) {
    const m1 = lo + (hi - lo) / 3
    const m2 = hi - (hi - lo) / 3
    const v1 = fn(m1)
    const v2 = fn(m2)
    if (!Number.isFinite(v1) || !Number.isFinite(v2)) break
    if (buscarMax ? v1 < v2 : v1 > v2) lo = m1
    else hi = m2
  }
  return fn((lo + hi) / 2)
}

function analizarParidadYPeriodicidad(fnRaw) {
  const muestrasParidad = [
    0.17, 0.35, 0.52, 0.73, 0.91, 1.15, 1.42, 1.78, 2.13, 2.57, 3.04, 3.61,
    4.28, 5.19, 6.45, 7.82, 9.37, 11.6, 14.2, 17.5,
  ]

  let paresValidas = 0
  let esPar = true
  let esImpar = true
  let dominioAsimetrico = false

  for (const x of muestrasParidad) {
    const yPos = fnRaw(x)
    const yNeg = fnRaw(-x)
    const okPos = Number.isFinite(yPos) && Math.abs(yPos) < 1e6
    const okNeg = Number.isFinite(yNeg) && Math.abs(yNeg) < 1e6

    if (okPos !== okNeg) {
      dominioAsimetrico = true
      esPar = false
      esImpar = false
      break
    }
    if (!okPos) continue

    paresValidas++
    const escala = Math.max(1, Math.abs(yPos), Math.abs(yNeg))
    if (Math.abs(yNeg - yPos) > 1e-5 * escala) esPar = false
    if (Math.abs(yNeg + yPos) > 1e-5 * escala) esImpar = false
  }

  let paridad = 'ninguna'
  if (!dominioAsimetrico && paresValidas >= 6) {
    if (esPar && !esImpar) paridad = 'par'
    else if (esImpar && !esPar) paridad = 'impar'
    else if (esPar && esImpar) paridad = 'nula'
  }

  // Detección de periodicidad (descartando funciones constantes)
  const ptsBase = [-11.3, -7.1, -3.7, -1.2, 0.4, 2.3, 5.8, 9.4, 13.7]
  const valsBase = ptsBase.map((x) => fnRaw(x)).filter((v) => Number.isFinite(v) && Math.abs(v) < 1e5)
  const esConstante =
    valsBase.length >= 4 &&
    Math.max(...valsBase) - Math.min(...valsBase) < 1e-6

  let periodo = null
  if (!esConstante && valsBase.length >= 4) {
    const candidatos = [
      Math.PI / 6,
      Math.PI / 4,
      Math.PI / 3,
      Math.PI / 2,
      (2 * Math.PI) / 3,
      Math.PI,
      (3 * Math.PI) / 2,
      2 * Math.PI,
      3 * Math.PI,
      4 * Math.PI,
      0.5,
      1,
      2,
      3,
      4,
      5,
      6,
      10,
    ]
    for (let m = 1; m <= 12; m++) {
      candidatos.push((2 * Math.PI) / m)
    }
    for (let q = 1; q <= 12; q++) {
      for (let p = 1; p <= 8; p++) {
        const candidato = (p * Math.PI) / q
        if (candidato <= 25) candidatos.push(candidato)
      }
    }

    // También estimar posibles períodos a partir de ceros consecutivos
    const cerosLocales = encontrarCeros(fnRaw, -15, 15, 600, [])
    for (let i = 1; i < cerosLocales.length; i++) {
      const diff = cerosLocales[i] - cerosLocales[i - 1]
      if (diff > 0.15 && diff < 25) {
        candidatos.push(diff, 2 * diff)
      }
    }

    candidatos.sort((a, b) => a - b)
    const candidatosUnicos = candidatos.filter(
      (x, i) => i === 0 || Math.abs(x - candidatos[i - 1]) > 1e-8
    )

    const muestrasPer = [
      -13.2, -9.8, -6.4, -4.1, -2.3, -0.9, 0.2, 1.3, 2.7, 4.5, 6.9, 9.1, 12.4,
    ]

    for (const T of candidatosUnicos) {
      if (T <= 0.1) continue
      let validos = 0
      let coincide = true
      for (const x of muestrasPer) {
        const y1 = fnRaw(x)
        const y2 = fnRaw(x + T)
        const ok1 = Number.isFinite(y1) && Math.abs(y1) < 1e5
        const ok2 = Number.isFinite(y2) && Math.abs(y2) < 1e5
        if (ok1 !== ok2) {
          coincide = false
          break
        }
        if (!ok1) continue
        validos++
        const escala = Math.max(1, Math.abs(y1), Math.abs(y2))
        if (Math.abs(y2 - y1) > 1e-5 * escala) {
          coincide = false
          break
        }
      }
      if (coincide && validos >= 6) {
        periodo = T
        break
      }
    }
  }

  return { paridad, periodo }
}

function analizarDominioEImagen(fnRaw, xMin, xMax, verticales, horizontales, puntosRupturaExtra = []) {
  const esRealValido = (x) => {
    const y = fnRaw(x)
    return Number.isFinite(y)
  }

  const xs = construirMallaHibrida(xMin, xMax, 1200)
  const fronteras = []

  let prevX = xs[0]
  let prevOk = esRealValido(prevX)

  for (let i = 1; i < xs.length; i++) {
    const x = xs[i]
    const ok = esRealValido(x)
    if (ok !== prevOk) {
      const borde = biseccionPredicado(esRealValido, prevX, x)
      const limpio = Math.abs(borde) < 1e-9 ? 0 : borde
      if (!fronteras.some((f) => Math.abs(f - limpio) < 1e-3)) {
        fronteras.push(limpio)
      }
    }
    prevX = x
    prevOk = ok
  }

  const rupturas = [...fronteras, ...verticales, ...puntosRupturaExtra]
    .filter((x) => x > xMin + 1e-5 && x < xMax - 1e-5)
    .sort((a, b) => a - b)
    .filter((x, i, arr) => i === 0 || Math.abs(x - arr[i - 1]) > 1e-3)

  const cortes = [xMin, ...rupturas, xMax]
  const intervalosDominio = []
  const excluidosX = []

  for (let i = 0; i < cortes.length - 1; i++) {
    const a = cortes[i]
    const b = cortes[i + 1]
    const mid = (a + b) / 2
    if (!esRealValido(mid)) continue

    const esAsintotaA = verticales.some((v) => Math.abs(v - a) < 1e-3)
    const esAsintotaB = verticales.some((v) => Math.abs(v - b) < 1e-3)
    const abiertoIzq = a > xMin + 1e-5 && (esAsintotaA || !esRealValido(a))
    const abiertoDer = b < xMax - 1e-5 && (esAsintotaB || !esRealValido(b))

    if (abiertoIzq && !excluidosX.some((p) => Math.abs(p - a) < 1e-3)) {
      excluidosX.push(a)
    }
    if (abiertoDer && !excluidosX.some((p) => Math.abs(p - b) < 1e-3)) {
      excluidosX.push(b)
    }

    // Fusionar intervalos contiguos si el punto intermedio sí pertenece al dominio
    if (
      intervalosDominio.length > 0 &&
      !abiertoIzq &&
      !intervalosDominio[intervalosDominio.length - 1].abiertoDer &&
      Math.abs(intervalosDominio[intervalosDominio.length - 1].b - a) < 1e-4
    ) {
      intervalosDominio[intervalosDominio.length - 1].b = b
      intervalosDominio[intervalosDominio.length - 1].abiertoDer = abiertoDer
      intervalosDominio[intervalosDominio.length - 1].infDer = Math.abs(b - xMax) < 1e-4
    } else {
      intervalosDominio.push({
        a,
        b,
        abiertoIzq,
        abiertoDer,
        infIzq: Math.abs(a - xMin) < 1e-4,
        infDer: Math.abs(b - xMax) < 1e-4,
      })
    }
  }

  const subIntervalosY = []

  for (const dom of intervalosDominio) {
    const margenA = dom.abiertoIzq ? Math.min(0.03, (dom.b - dom.a) * 0.05) : 0
    const margenB = dom.abiertoDer ? Math.min(0.03, (dom.b - dom.a) * 0.05) : 0
    const start = dom.a + margenA
    const end = dom.b - margenB
    if (end <= start) continue

    const pasosSub = 480
    const h = (end - start) / pasosSub
    let yLo = Infinity
    let yHi = -Infinity
    const pts = []

    for (let k = 0; k <= pasosSub; k++) {
      const x = start + k * h
      const y = fnRaw(x)
      if (Number.isFinite(y) && Math.abs(y) < 1e5) {
        pts.push({ x, y })
        if (y < yLo) yLo = y
        if (y > yHi) yHi = y
      }
    }

    if (pts.length < 2) continue

    // Refinar mínimos y máximos locales interiores para obtener cotas exactas
    for (let k = 1; k < pts.length - 1; k++) {
      if (pts[k].y <= pts[k - 1].y && pts[k].y <= pts[k + 1].y) {
        const yRef = refinarExtremoLocal(fnRaw, pts[k - 1].x, pts[k + 1].x, false)
        if (Number.isFinite(yRef) && yRef < yLo) yLo = yRef
      }
      if (pts[k].y >= pts[k - 1].y && pts[k].y >= pts[k + 1].y) {
        const yRef = refinarExtremoLocal(fnRaw, pts[k - 1].x, pts[k + 1].x, true)
        if (Number.isFinite(yRef) && yRef > yHi) yHi = yRef
      }
    }

    const ys = pts.map((p) => p.y)
    let tiendeMasInf = false
    let tiendeMenosInf = false

    if (dom.abiertoIzq && ys.length >= 6) {
      if (ys[0] > ys[3] + 2 && ys[0] > 10) tiendeMasInf = true
      if (ys[0] < ys[3] - 2 && ys[0] < -10) tiendeMenosInf = true
    }
    if (dom.abiertoDer && ys.length >= 6) {
      const u = ys.length - 1
      if (ys[u] > ys[u - 3] + 2 && ys[u] > 10) tiendeMasInf = true
      if (ys[u] < ys[u - 3] - 2 && ys[u] < -10) tiendeMenosInf = true
    }
    if (dom.infIzq && ys.length >= 6 && horizontales.length === 0) {
      if (ys[0] > ys[4] + 2 && ys[0] > 20) tiendeMasInf = true
      if (ys[0] < ys[4] - 2 && ys[0] < -20) tiendeMenosInf = true
    }
    if (dom.infDer && ys.length >= 6 && horizontales.length === 0) {
      const u = ys.length - 1
      if (ys[u] > ys[u - 4] + 2 && ys[u] > 20) tiendeMasInf = true
      if (ys[u] < ys[u - 4] - 2 && ys[u] < -20) tiendeMenosInf = true
    }

    const asintotaEnLo = horizontales.some((ah) => Math.abs(ah.y - yLo) < 0.08)
    const asintotaEnHi = horizontales.some((ah) => Math.abs(ah.y - yHi) < 0.08)

    subIntervalosY.push({
      lo: tiendeMenosInf ? -Infinity : asintotaEnLo ? horizontales.find((ah) => Math.abs(ah.y - yLo) < 0.08).y : yLo,
      hi: tiendeMasInf ? Infinity : asintotaEnHi ? horizontales.find((ah) => Math.abs(ah.y - yHi) < 0.08).y : yHi,
      abiertoLo: tiendeMenosInf || asintotaEnLo,
      abiertoHi: tiendeMasInf || asintotaEnHi,
    })
  }

  subIntervalosY.sort((u, v) => u.lo - v.lo)
  const intervalosImagen = []
  for (const seg of subIntervalosY) {
    if (intervalosImagen.length === 0) {
      intervalosImagen.push({ ...seg })
      continue
    }
    const prev = intervalosImagen[intervalosImagen.length - 1]
    if (seg.lo <= prev.hi + 1e-3) {
      if (Math.abs(seg.lo - prev.hi) < 1e-3) {
        prev.abiertoHi = prev.abiertoHi && seg.abiertoLo
      }
      if (seg.hi > prev.hi) {
        prev.hi = seg.hi
        prev.abiertoHi = seg.abiertoHi
      } else if (Math.abs(seg.hi - prev.hi) < 1e-3) {
        prev.abiertoHi = prev.abiertoHi && seg.abiertoHi
      }
    } else {
      intervalosImagen.push({ ...seg })
    }
  }

  const simetria = analizarParidadYPeriodicidad(fnRaw)

  return { intervalosDominio, excluidosX, intervalosImagen, simetria }
}

// ============================================================================
// SLIDER DE PARÁMETRO
// ============================================================================

function SliderParametro({
  simboloTex,
  descripcion,
  value,
  min,
  max,
  step,
  onChange,
  color,
  disabled = false,
}) {
  const [texto, setTexto] = useState(String(value))
  const [enfocado, setEnfocado] = useState(false)

  const sliderMin = Math.min(min, Number.isFinite(value) ? value : min)
  const sliderMax = Math.max(max, Number.isFinite(value) ? value : max)

  const confirmarTexto = (raw) => {
    const limpio = normalizarExpresion(raw.trim()).replace(',', '.')
    if (!limpio) return
    try {
      const val = Number(parse(limpio).evaluate())
      if (Number.isFinite(val)) {
        onChange(val)
        setTexto(String(val))
      }
    } catch {
      const num = parseFloat(raw.replace(',', '.'))
      if (Number.isFinite(num)) {
        onChange(num)
        setTexto(String(num))
      }
    }
  }

  return (
    <div className="control" style={{ marginBottom: '14px', maxWidth: '100%' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '6px',
          marginBottom: '6px',
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            color,
            fontSize: '14px',
          }}
        >
          <Formula tex={simboloTex} />
          {descripcion && (
            <span style={{ opacity: 0.85, fontSize: '12.5px' }}>
              ({descripcion})
            </span>
          )}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginLeft: 'auto' }}>
          <input
            type="text"
            inputMode="decimal"
            aria-label={descripcion || simboloTex}
            disabled={disabled}
            value={enfocado ? texto : String(value)}
            onFocus={() => {
              setTexto(String(value))
              setEnfocado(true)
            }}
            onChange={(e) => {
              const raw = e.target.value
              setTexto(raw)
              const num = parseFloat(raw.replace(',', '.'))
              if (Number.isFinite(num) && !raw.endsWith('.') && raw !== '-') {
                onChange(num)
              }
            }}
            onBlur={() => {
              confirmarTexto(texto)
              setEnfocado(false)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                confirmarTexto(texto)
                e.currentTarget.blur()
              }
            }}
            style={{
              width: '76px',
              padding: '3px 6px',
              textAlign: 'center',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: '13px',
              borderRadius: '7px',
              border: `1px solid ${color || '#6b7280'}`,
              background: 'rgba(148, 163, 184, 0.08)',
              color: 'inherit',
            }}
          />
          <span style={{ fontSize: '11.5px', opacity: 0.65, whiteSpace: 'nowrap' }}>
            <Formula tex={`[${sliderMin},\\, ${sliderMax}]`} />
          </span>
        </div>
      </div>

      <input
        type="range"
        min={sliderMin}
        max={sliderMax}
        step={step}
        disabled={disabled}
        value={Math.max(sliderMin, Math.min(sliderMax, value))}
        onPointerUp={(e) => e.currentTarget.blur()}
        onChange={(e) => {
          const v = Number(e.target.value)
          onChange(v)
          setTexto(String(v))
        }}
      />
    </div>
  )
}

function EjesYViewport({ fallbackBounds, boundsRef, onViewportChange }) {
  const pane = usePaneContext()
  const [xMin, xMax] = pane?.xPaneRange ?? fallbackBounds.x
  const [yMin, yMax] = pane?.yPaneRange ?? fallbackBounds.y

  useEffect(() => {
    if (boundsRef) {
      boundsRef.current = { x: [xMin, xMax], y: [yMin, yMax] }
    }
    if (onViewportChange) {
      onViewportChange([xMin, xMax, yMin, yMax])
    }
  }, [xMin, xMax, yMin, yMax, boundsRef, onViewportChange])

  const paso = pasoLimpio(Math.max(xMax - xMin, yMax - yMin), 12)
  const label = (n) =>
    Math.abs(n) < paso * 1e-4 ? '' : String(Number(n.toPrecision(6)))

  return (
    <Coordinates.Cartesian
      xAxis={{ lines: paso, labels: label }}
      yAxis={{ lines: paso, labels: label }}
    />
  )
}

// ============================================================================
// Visor: tokens, parser y render (fracciones, exponentes, |x|, funciones)
// ============================================================================

const TOKENS_VISOR = [
  { raw: 'arcsen(', vis: 'arcsen(' },
  { raw: 'arccos(', vis: 'arccos(' },
  { raw: 'arctg(', vis: 'arctg(' },
  { raw: 'asin(', vis: 'arcsen(' },
  { raw: 'acos(', vis: 'arccos(' },
  { raw: 'atan(', vis: 'arctg(' },
  { raw: 'log10(', vis: 'log(' },
  { raw: 'sqrt(', vis: '√(' },
  { raw: 'cbrt(', vis: '∛(' },
  { raw: 'raiz(', vis: '√(' },
  { raw: 'sen(', vis: 'sen(' },
  { raw: 'sin(', vis: 'sen(' },
  { raw: 'cos(', vis: 'cos(' },
  { raw: 'tan(', vis: 'tg(' },
  { raw: 'tg(', vis: 'tg(' },
  { raw: 'ln(', vis: 'ln(' },
  { raw: 'log(', vis: 'log(' },
  { raw: 'exp(', vis: 'exp(' },
  { raw: 'abs(', vis: '|' },
  { raw: 'pi', vis: 'π' },
]

const ESTILO_HUECO = {
  display: 'inline-block',
  width: '10px',
  height: '13px',
  border: '1px dashed rgba(56, 189, 248, 0.75)',
  borderRadius: '2px',
  margin: '0 1px',
}

function cierreParentesis(expr, abre, fin = expr.length) {
  let nivel = 0
  for (let p = abre; p < fin; p++) {
    if (expr[p] === '(') nivel++
    else if (expr[p] === ')') {
      nivel--
      if (nivel === 0) return p
    }
  }
  return -1
}

// Divide [ini, fin) en nodos: char | tok | sup | abs | frac
// Fracción  = "(num)/(den)"  (no seguida de ^)
// Exponente = "^(exp)"
function parsear(expr, ini, fin) {
  const nodos = []
  let i = ini
  while (i < fin) {
    const ch = expr[i]

    if (ch === '^' && expr[i + 1] === '(') {
      const q = cierreParentesis(expr, i + 1, fin)
      if (q !== -1) {
        nodos.push({ tipo: 'sup', i, a: i + 2, b: q })
        i = q + 1
        continue
      }
    }

    if (expr.startsWith('abs(', i)) {
      const q = cierreParentesis(expr, i + 3, fin)
      if (q !== -1) {
        nodos.push({ tipo: 'abs', i, a: i + 4, b: q })
        i = q + 1
        continue
      }
    }

    if (ch === '(') {
      const p1 = cierreParentesis(expr, i, fin)
      if (p1 !== -1 && expr[p1 + 1] === '/' && expr[p1 + 2] === '(') {
        const p2 = cierreParentesis(expr, p1 + 2, fin)
        if (p2 !== -1 && expr[p2 + 1] !== '^') {
          nodos.push({ tipo: 'frac', i, p1, p2 })
          i = p2 + 1
          continue
        }
      }
    }

    const tok = TOKENS_VISOR.find((f) => expr.startsWith(f.raw, i))
    if (tok && i + tok.raw.length <= fin) {
      nodos.push({ tipo: 'tok', i, len: tok.raw.length, vis: tok.vis })
      i += tok.raw.length
      continue
    }

    nodos.push({ tipo: 'char', i, ch })
    i++
  }
  return nodos
}

function recolectarNodos(expr, ini, fin, acc) {
  for (const n of parsear(expr, ini, fin)) {
    acc.push(n)
    if (n.tipo === 'sup' || n.tipo === 'abs') recolectarNodos(expr, n.a, n.b, acc)
    else if (n.tipo === 'frac') {
      recolectarNodos(expr, n.i + 1, n.p1, acc)
      recolectarNodos(expr, n.p1 + 3, n.p2, acc)
    }
  }
  return acc
}

// Posiciones donde el cursor puede estar (se saltean las "ocultas": entre ^ y (, entre ")" "/" "(", dentro de tokens)
function posicionesValidas(expr) {
  const set = new Set([0])
  const rec = (ini, fin) => {
    set.add(ini)
    for (const n of parsear(expr, ini, fin)) {
      if (n.tipo === 'char') set.add(n.i + 1)
      else if (n.tipo === 'tok') set.add(n.i + n.len)
      else if (n.tipo === 'sup' || n.tipo === 'abs') {
        rec(n.a, n.b)
        set.add(n.b + 1)
      } else if (n.tipo === 'frac') {
        rec(n.i + 1, n.p1)
        rec(n.p1 + 3, n.p2)
        set.add(n.p2 + 1)
      }
    }
  }
  rec(0, expr.length)
  return [...set].sort((a, b) => a - b)
}

function ajustarCursor(expr, c) {
  const v = posicionesValidas(expr)
  const cc = Math.max(0, Math.min(c, expr.length))
  let mejor = v[0]
  let dist = Infinity
  for (const p of v) {
    const d = Math.abs(p - cc)
    if (d < dist) {
      dist = d
      mejor = p
    }
  }
  return mejor
}

// ---- Operando a la izquierda del cursor (para convertir "a/" en fracción) ----
function inicioAtomoIzq(expr, fin) {
  if (fin <= 0) return -1
  const ch = expr[fin - 1]
  if (ch === ')') {
    let nivel = 0
    for (let p = fin - 1; p >= 0; p--) {
      if (expr[p] === ')') nivel++
      else if (expr[p] === '(') {
        nivel--
        if (nivel === 0) {
          const m = /[a-zA-Z]+[0-9]*$/.exec(expr.slice(0, p)) // nombre de función
          return m ? p - m[0].length : p
        }
      }
    }
    return -1
  }
  if (/[0-9.]/.test(ch)) {
    let p = fin
    while (p > 0 && /[0-9.]/.test(expr[p - 1])) p--
    return p
  }
  if (expr.slice(0, fin).endsWith('pi')) return fin - 2
  if (/[a-zA-Z]/.test(ch)) return fin - 1
  return -1
}

function inicioOperandoIzq(expr, pos) {
  let ini = inicioAtomoIzq(expr, pos)
  if (ini < 0) return -1
  for (;;) {
    if (ini > 0 && expr[ini - 1] === '^') {
      const b = inicioAtomoIzq(expr, ini - 1)
      if (b < 0) break
      ini = b
      continue
    }
    // a/b + "/" -> (a/b)/()
    if (ini > 1 && expr[ini - 1] === '/' && expr[ini] === '(' && expr[ini - 2] === ')') {
      const b = inicioAtomoIzq(expr, ini - 1)
      if (b < 0) break
      ini = b
      continue
    }
    break
  }
  return ini
}

function esGrupoCompleto(s) {
  return s[0] === '(' && cierreParentesis(s, 0, s.length) === s.length - 1
}

// ---- Render ----
function renderSeg(expr, ini, fin, cursor, conInicio) {
  const out = []
  const cur = (p) =>
    cursor === p ? <span key={`cur-${p}`} className="calc-cursor" /> : null

  if (conInicio) out.push(cur(ini))

  for (const n of parsear(expr, ini, fin)) {
    if (n.tipo === 'char') {
      const ch = n.ch
      let mostrar = ch
      let color = 'inherit'
      let fontStyle = 'normal'
      if (ch === '*') { mostrar = '·'; color = '#fbbf24' }
      else if (ch === '-') { mostrar = '−'; color = '#fbbf24' }
      else if (ch === '+' || ch === '/' || ch === '(' || ch === ')') color = '#fbbf24'
      else if (ch === 'x' || ch === 'e') { color = '#38bdf8'; fontStyle = 'italic' }
      out.push(
        <span key={`c-${n.i}`} data-pos={n.i} data-end={n.i + 1} style={{ color, fontStyle, padding: '0 0.5px' }}>
          {mostrar}
        </span>
      )
      out.push(cur(n.i + 1))
      continue
    }

    if (n.tipo === 'tok') {
      const esFn = n.vis.endsWith('(')
      out.push(
        <span key={`t-${n.i}`} data-pos={n.i} data-end={n.i + n.len}>
          {esFn ? (
            <>
              <span style={{ color: '#c084fc' }}>{n.vis.slice(0, -1)}</span>
              <span style={{ color: '#fbbf24' }}>(</span>
            </>
          ) : (
            <span
              style={{
                color: n.vis === 'π' ? '#38bdf8' : '#c084fc',
                fontStyle: n.vis === 'π' ? 'italic' : 'normal',
                fontWeight: n.vis === '|' ? 500 : undefined,
              }}
            >
              {n.vis}
            </span>
          )}
        </span>
      )
      out.push(cur(n.i + n.len))
      continue
    }

    if (n.tipo === 'sup') {
      out.push(
        <span
          key={`s-${n.i}`}
          data-pos={n.i}
          data-end={n.b + 1}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            fontSize: '0.72em',
            lineHeight: 1,
            position: 'relative',
            top: '-0.55em',
            margin: '0 1px',
          }}
        >
          {renderSeg(expr, n.a, n.b, cursor, true)}
          {n.a === n.b && <span style={ESTILO_HUECO} />}
        </span>
      )
      out.push(cur(n.b + 1))
      continue
    }

    if (n.tipo === 'abs') {
      const barra = (k) => (
        <span key={k} style={{ color: '#c084fc', fontWeight: 500, padding: '0 1px' }}>|</span>
      )
      out.push(
        <span key={`a-${n.i}`} data-pos={n.i} data-end={n.b + 1}>
          {barra('l')}
          {renderSeg(expr, n.a, n.b, cursor, true)}
          {n.a === n.b && <span style={ESTILO_HUECO} />}
          {barra('r')}
        </span>
      )
      out.push(cur(n.b + 1))
      continue
    }

    if (n.tipo === 'frac') {
      const numIni = n.i + 1
      const denIni = n.p1 + 3
      out.push(
        <span
          key={`f-${n.i}`}
          data-pos={n.i}
          data-end={n.p2 + 1}
          style={{
            display: 'inline-flex',
            flexDirection: 'column',
            alignItems: 'center',
            verticalAlign: 'middle',
            margin: '0 4px',
            fontSize: '0.92em',
            lineHeight: 1.25,
          }}
        >
          <span
            data-pos={numIni}
            data-end={n.p1}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 5px',
              minWidth: '1em',
              borderBottom: '1.6px solid currentColor',
            }}
          >
            {renderSeg(expr, numIni, n.p1, cursor, true)}
            {numIni === n.p1 && <span style={ESTILO_HUECO} />}
          </span>
          <span
            data-pos={denIni}
            data-end={n.p2}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 5px',
              minWidth: '1em',
            }}
          >
            {renderSeg(expr, denIni, n.p2, cursor, true)}
            {denIni === n.p2 && <span style={ESTILO_HUECO} />}
          </span>
        </span>
      )
      out.push(cur(n.p2 + 1))
    }
  }
  return out
}

// El JSX del visor ya dibuja el cursor en la posición 0, por eso conInicio = false
function renderizarSegmentoVisor(expr, inicio, fin, cursor) {
  return renderSeg(expr, inicio, fin, cursor, false)
}

const TECLAS_CALCULADORA = [
  [
    { label: 'x', insert: 'x', tipo: 'var' },
    { label: 'π', insert: 'pi', tipo: 'var' },
    { label: 'e', insert: 'e', tipo: 'var' },
    { label: '◀', action: 'left', tipo: 'nav' },
    { label: '▶', action: 'right', tipo: 'nav' },
    { label: '⌫', action: 'backspace', tipo: 'accion' },
    { label: 'AC', action: 'clear', tipo: 'danger' },
  ],
  [
    { label: 'x²', action: 'pow2', tipo: 'fn' },
    { label: 'xⁿ', action: 'pown', tipo: 'fn' },
    { label: '√□', insert: 'sqrt()', cursorOffset: -1, tipo: 'fn' },
    { label: '∛□', insert: 'cbrt()', cursorOffset: -1, tipo: 'fn' },
    { label: '|□|', insert: 'abs()', cursorOffset: -1, tipo: 'fn' },
    { label: '1/□', action: 'inv', tipo: 'fn' },
    { label: '□/□', action: 'div', tipo: 'op' },
  ],
  [
    { label: 'sen', insert: 'sen()', cursorOffset: -1, tipo: 'fn' },
    { label: 'cos', insert: 'cos()', cursorOffset: -1, tipo: 'fn' },
    { label: 'tg', insert: 'tg()', cursorOffset: -1, tipo: 'fn' },
    { label: '7', insert: '7', tipo: 'num' },
    { label: '8', insert: '8', tipo: 'num' },
    { label: '9', insert: '9', tipo: 'num' },
    { label: '×', insert: '*', tipo: 'op' },
  ],
  [
    { label: 'ln', insert: 'ln()', cursorOffset: -1, tipo: 'fn' },
    { label: 'log', insert: 'log10()', cursorOffset: -1, tipo: 'fn' },
    { label: 'eˣ', action: 'expe', tipo: 'fn' },
    { label: '4', insert: '4', tipo: 'num' },
    { label: '5', insert: '5', tipo: 'num' },
    { label: '6', insert: '6', tipo: 'num' },
    { label: '−', insert: '-', tipo: 'op' },
  ],
  [
    { label: 'arcsen', insert: 'arcsen()', cursorOffset: -1, tipo: 'fn' },
    { label: 'arccos', insert: 'arccos()', cursorOffset: -1, tipo: 'fn' },
    { label: 'arctg', insert: 'arctg()', cursorOffset: -1, tipo: 'fn' },
    { label: '1', insert: '1', tipo: 'num' },
    { label: '2', insert: '2', tipo: 'num' },
    { label: '3', insert: '3', tipo: 'num' },
    { label: '+', insert: '+', tipo: 'op' },
  ],
  [
    { label: '(', action: 'open', tipo: 'op' },
    { label: ')', action: 'close', tipo: 'op' },
    { label: '0', insert: '0', tipo: 'num', span: 3 },
    { label: '.', insert: '.', tipo: 'num', span: 2 },
  ],
]

function InputCorteTramo({ value, onChange, ariaLabel }) {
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
        if (Number.isFinite(num) && !raw.endsWith('.') && raw !== '-') {
          onChange(num)
        }
      }}
      onBlur={() => {
        setEnfocado(false)
        const num = parseFloat(texto.replace(',', '.'))
        if (Number.isFinite(num)) onChange(num)
        setTexto(String(value))
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      style={{
        width: '54px',
        padding: '2px 5px',
        textAlign: 'center',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '13px',
        borderRadius: '6px',
        border: '1px solid rgba(56, 189, 248, 0.5)',
        background: 'rgba(15, 23, 42, 0.55)',
        color: 'inherit',
      }}
    />
  )
}

function CalculadoraFuncion({
  modoTramos,
  onToggleModoTramos,
  expr,
  onChangeExpr,
  tramosConfig,
  onChangeTramosConfig,
  gActiva,
  onToggleGActiva,
  exprG,
  onChangeExprG,
  estadoCompilacion,
  version,
}) {
  // Objetivo activo: 'f', 't0', 't1', 't2', o 'g'
  const [objetivo, setObjetivo] = useState('f')
  const [cursor, setCursor] = useState(expr.length)
  const [versionVista, setVersionVista] = useState(version)

  const objetivoEfectivo =
    objetivo === 'g' && gActiva
      ? 'g'
      : modoTramos
        ? ['t0', 't1', 't2'].includes(objetivo)
          ? objetivo
          : 't0'
        : 'f'

  const exprActiva =
    objetivoEfectivo === 'g'
      ? exprG
      : objetivoEfectivo === 't0'
        ? tramosConfig.exprs[0]
        : objetivoEfectivo === 't1'
          ? tramosConfig.exprs[1]
          : objetivoEfectivo === 't2'
            ? tramosConfig.exprs[2]
            : expr

  if (version !== versionVista) {
    setVersionVista(version)
    const lenInicial = modoTramos ? tramosConfig.exprs[0].length : expr.length
    setObjetivo(modoTramos ? 't0' : 'f')
    setCursor(lenInicial)
  }

  const actualizarExprActiva = useCallback(
    (nueva) => {
      if (objetivoEfectivo === 'g') {
        onChangeExprG(nueva)
      } else if (objetivoEfectivo === 't0') {
        const copia = [...tramosConfig.exprs]
        copia[0] = nueva
        onChangeTramosConfig({ ...tramosConfig, exprs: copia })
      } else if (objetivoEfectivo === 't1') {
        const copia = [...tramosConfig.exprs]
        copia[1] = nueva
        onChangeTramosConfig({ ...tramosConfig, exprs: copia })
      } else if (objetivoEfectivo === 't2') {
        const copia = [...tramosConfig.exprs]
        copia[2] = nueva
        onChangeTramosConfig({ ...tramosConfig, exprs: copia })
      } else {
        onChangeExpr(nueva)
      }
    },
    [
      objetivoEfectivo,
      onChangeExpr,
      onChangeExprG,
      tramosConfig,
      onChangeTramosConfig,
    ]
  )

  const [tecladoAbierto, setTecladoAbierto] = useState(true)
  const visorRef = useRef(null)

  const cursorSeguro = ajustarCursor(exprActiva, cursor)

  const reemplazar = (nueva, nuevoCursor) => {
    actualizarExprActiva(nueva)
    setCursor(ajustarCursor(nueva, nuevoCursor))
  }

  const insertarEnCursor = (texto, offset = 0) => {
    const pos = cursorSeguro
    reemplazar(
      exprActiva.slice(0, pos) + texto + exprActiva.slice(pos),
      pos + texto.length + offset
    )
  }

  const moverIzquierda = () => {
    let ant = null
    for (const p of posicionesValidas(exprActiva)) if (p < cursorSeguro) ant = p
    if (ant !== null) setCursor(ant)
  }

  const moverDerecha = () => {
    const sig = posicionesValidas(exprActiva).find((p) => p > cursorSeguro)
    if (sig !== undefined) setCursor(sig)
  }

  // x, π, e: agrega * si hace falta (evita "xe", "2e3", etc.)
  const insertarVariable = (txt) => {
    const antes = exprActiva.slice(0, cursorSeguro)
    const necesitaMul =
      /[a-zA-Z]$/.test(antes) || (txt === 'e' && /[0-9.]$/.test(antes))
    insertarEnCursor((necesitaMul ? '*' : '') + txt)
  }

  // "a/" -> (a)/(▯) con el cursor en el denominador. Sin operando: ()/()
  const insertarDivision = () => {
    const pos = cursorSeguro
    const ini = inicioOperandoIzq(exprActiva, pos)
    if (ini === -1) {
      insertarEnCursor('()/()', -4)
      return
    }
    const operando = exprActiva.slice(ini, pos)
    const num = esGrupoCompleto(operando) ? operando : `(${operando})`
    reemplazar(
      exprActiva.slice(0, ini) + num + '/()' + exprActiva.slice(pos),
      ini + num.length + 2
    )
  }

  // Exponente: siempre "^( )". Si falta base se usa x.
  const insertarPotencia = (exp = '', base = null) => {
    const antes = exprActiva.slice(0, cursorSeguro)
    const prefijo =
      base ?? (cursorSeguro === 0 || /[+\-*/(]$/.test(antes) ? 'x' : '')
    insertarEnCursor(`${prefijo}^(${exp})`, exp ? 0 : -1)
  }

  const escribirCaracter = (ch) => {
    if (ch === ')' && exprActiva[cursorSeguro] === ')') return moverDerecha()
    if (ch === '(') return insertarEnCursor('()', -1)
    if (ch === '/') return insertarDivision()
    if (ch === '^') return insertarPotencia('')
    if (ch === 'x' && exprActiva[cursorSeguro - 1] === 'x') return insertarEnCursor('*x')
    return insertarEnCursor(ch)
  }

  const borrarAtras = () => {
    const pos = cursorSeguro
    if (pos === 0) return
    const s = exprActiva
    const nodos = recolectarNodos(s, 0, s.length, [])

    // inicio del denominador
    const frDen = nodos.find((n) => n.tipo === 'frac' && n.p1 + 3 === pos)
    if (frDen) {
      if (frDen.p2 === frDen.p1 + 3) {
        const num = s.slice(frDen.i + 1, frDen.p1)
        reemplazar(s.slice(0, frDen.i) + num + s.slice(frDen.p2 + 1), frDen.i + num.length)
      } else setCursor(frDen.p1)
      return
    }
    // inicio del numerador
    const frNum = nodos.find((n) => n.tipo === 'frac' && n.i + 1 === pos)
    if (frNum) {
      if (frNum.p1 === frNum.i + 1 && frNum.p2 === frNum.p1 + 3) {
        reemplazar(s.slice(0, frNum.i) + s.slice(frNum.p2 + 1), frNum.i)
      } else setCursor(frNum.i)
      return
    }
    // inicio de un exponente
    const sup = nodos.find((n) => n.tipo === 'sup' && n.a === pos)
    if (sup) {
      if (sup.a === sup.b) reemplazar(s.slice(0, sup.i) + s.slice(sup.b + 1), sup.i)
      else setCursor(sup.i)
      return
    }
    // |□|
    const ab = nodos.find((n) => n.tipo === 'abs' && n.a === pos)
    if (ab) {
      reemplazar(s.slice(0, ab.i) + s.slice(ab.a, ab.b) + s.slice(ab.b + 1), ab.i)
      return
    }
    // función o π: se quita el nombre (y el paréntesis de cierre, dejando el contenido)
    const tok = nodos.find((n) => n.tipo === 'tok' && n.i + n.len === pos)
    if (tok) {
      if (tok.vis.endsWith('(')) {
        const q = cierreParentesis(s, pos - 1)
        reemplazar(
          q === -1
            ? s.slice(0, tok.i) + s.slice(pos)
            : s.slice(0, tok.i) + s.slice(pos, q) + s.slice(q + 1),
          tok.i
        )
      } else reemplazar(s.slice(0, tok.i) + s.slice(pos), tok.i)
      return
    }

    const ch = s[pos - 1]
    if (ch === ')') return moverIzquierda() // entra al grupo, no lo desbalancea
    if (ch === '(') {
      const q = cierreParentesis(s, pos - 1)
      reemplazar(
        q === -1
          ? s.slice(0, pos - 1) + s.slice(pos)
          : s.slice(0, pos - 1) + s.slice(pos, q) + s.slice(q + 1),
        pos - 1
      )
      return
    }
    reemplazar(s.slice(0, pos - 1) + s.slice(pos), pos - 1)
  }

  const borrarAdelante = () => {
    const pos = cursorSeguro
    const sig = posicionesValidas(exprActiva).find((p) => p > pos)
    if (sig === undefined) return
    const seg = exprActiva.slice(pos, sig)
    if (seg === 'pi' || (seg.length === 1 && seg !== '(' && seg !== ')')) {
      reemplazar(exprActiva.slice(0, pos) + exprActiva.slice(sig), pos)
    } else setCursor(sig)
  }

  useEffect(() => {
    const onGlobalKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return

      const activo = document.activeElement
      const tag = activo?.tagName?.toLowerCase()
      const tipo = activo?.type
      const escribible =
        tag === 'textarea' ||
        tag === 'select' ||
        activo?.isContentEditable ||
        (tag === 'input' && !['range', 'checkbox', 'radio', 'button'].includes(tipo))
      if (escribible) return

      // un slider enfocado conserva sus flechas
      if (
        tag === 'input' &&
        tipo === 'range' &&
        (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End')
      ) {
        return
      }

      if (e.key === 'ArrowLeft') { e.preventDefault(); moverIzquierda(); return }
      if (e.key === 'ArrowRight') { e.preventDefault(); moverDerecha(); return }
      if (e.key === 'Home') { e.preventDefault(); setCursor(0); return }
      if (e.key === 'End') { e.preventDefault(); setCursor(exprActiva.length); return }
      if (e.key === 'Backspace') { e.preventDefault(); borrarAtras(); return }
      if (e.key === 'Delete') { e.preventDefault(); borrarAdelante(); return }
      if (e.key === '|') {
        e.preventDefault()
        if (exprActiva[cursorSeguro] === ')') moverDerecha()
        else insertarEnCursor('abs()', -1)
        return
      }
      if (e.key.length === 1 && /[0-9a-zA-Z+\-*/^().,]/.test(e.key)) {
        e.preventDefault()
        const ch = e.key === ',' ? '.' : e.key.toLowerCase()
        escribirCaracter(ch)
      }
    }

    window.addEventListener('keydown', onGlobalKeyDown)
    return () => window.removeEventListener('keydown', onGlobalKeyDown)
  })

  const manejarTeclaBoton = (tecla, e) => {
    e?.currentTarget?.blur()

    switch (tecla.action) {
      case 'clear': reemplazar('', 0); return
      case 'backspace': borrarAtras(); return
      case 'left': moverIzquierda(); return
      case 'right': moverDerecha(); return
      case 'pow2': insertarPotencia('2'); return
      case 'pown': insertarPotencia(''); return
      case 'expe': {
        const antes = exprActiva.slice(0, cursorSeguro)
        insertarPotencia('', (/[a-zA-Z0-9.]$/.test(antes) ? '*' : '') + 'e')
        return
      }
      case 'div': insertarDivision(); return
      case 'inv': insertarEnCursor('(1)/()', -1); return
      case 'open': escribirCaracter('('); return
      case 'close': escribirCaracter(')'); return
      default:
    }

    if (tecla.tipo === 'var') insertarVariable(tecla.insert)
    else insertarEnCursor(tecla.insert, tecla.cursorOffset || 0)
  }

  const manejarClicFilaVisor = (e, nuevoObjetivo, textoFila) => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setObjetivo(nuevoObjetivo)
    const target = e.target.closest?.('[data-pos]')
    if (!target) {
      setCursor(textoFila.length)
      return
    }
    const ini = Number(target.getAttribute('data-pos'))
    const fin = Number(target.getAttribute('data-end'))
    const rect = target.getBoundingClientRect()
    const destino = e.clientX > rect.left + rect.width / 2 ? fin : ini
    setCursor(ajustarCursor(textoFila, destino))
  }

  const estiloBoton = (tipo) => {
    const base = {
      padding: '8px 4px',
      borderRadius: '8px',
      fontSize: '14px',
      fontFamily: 'KaTeX_Main, Georgia, "Times New Roman", serif',
      fontWeight: tipo === 'num' || tipo === 'var' ? 'bold' : 'normal',
      border: '1px solid rgba(148, 163, 184, 0.35)',
      cursor: 'pointer',
    }
    if (tipo === 'var') return { ...base, color: '#38bdf8', borderColor: 'rgba(56, 189, 248, 0.45)' }
    if (tipo === 'fn') return { ...base, color: '#c084fc' }
    if (tipo === 'op') return { ...base, color: '#fbbf24' }
    if (tipo === 'nav') return { ...base, color: '#94a3b8', fontSize: '12px' }
    if (tipo === 'danger') return { ...base, color: '#f87171', borderColor: 'rgba(248, 113, 113, 0.45)' }
    return base
  }

  const { exprs, cortes, cerradosIzq, cantidad } = tramosConfig

  return (
    <div
      style={{
        maxWidth: '680px',
        margin: '12px auto 16px',
        borderRadius: '16px',
        border: '1px solid rgba(148, 163, 184, 0.38)',
        background: 'rgba(148, 163, 184, 0.05)',
        overflow: 'hidden',
      }}
    >
      <div
        ref={visorRef}
        style={{
          padding: '14px 16px',
          background: 'rgba(0, 0, 0, 0.22)',
          borderBottom: tecladoAbierto
            ? '1px solid rgba(148, 163, 184, 0.25)'
            : 'none',
          boxShadow: 'inset 0 0 0 1.5px rgba(56, 189, 248, 0.45)',
        }}
      >
        {/* Barra superior de estado y modos */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            marginBottom: '10px',
            fontSize: '11.5px',
          }}
        >
          <span>
            {estadoCompilacion === 'incompleta' ? (
              <span style={{ color: '#fbbf24' }}>● Completando expresión...</span>
            ) : estadoCompilacion === 'vacia' ? (
              <span>Escribe directamente con tu teclado o los botones</span>
            ) : (
              <span style={{ color: '#22c55e' }}>
                ● Editando{' '}
                <strong>
                  {objetivoEfectivo === 'g'
                    ? 'g(x)'
                    : objetivoEfectivo.startsWith('t')
                      ? `tramo ${Number(objetivoEfectivo[1]) + 1} de f(x)`
                      : 'f(x)'}
                </strong>
              </span>
            )}
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => {
                const siguiente = !modoTramos
                onToggleModoTramos(siguiente)
                setObjetivo(siguiente ? 't0' : 'f')
                setCursor(
                  siguiente
                    ? tramosConfig.exprs[0].length
                    : expr.length
                )
              }}
              style={{
                padding: '2px 9px',
                fontSize: '11.5px',
                borderColor: modoTramos ? '#38bdf8' : undefined,
                background: modoTramos ? 'rgba(56, 189, 248, 0.16)' : undefined,
              }}
            >
              {modoTramos ? '✓ Por tramos' : 'Por tramos'}
            </button>

            <button
              type="button"
              onClick={() => {
                const siguiente = !gActiva
                onToggleGActiva(siguiente)
                if (siguiente) {
                  setObjetivo('g')
                  setCursor(exprG.length)
                } else if (objetivoEfectivo === 'g') {
                  setObjetivo(modoTramos ? 't0' : 'f')
                  setCursor(modoTramos ? tramosConfig.exprs[0].length : expr.length)
                }
              }}
              style={{
                padding: '2px 9px',
                fontSize: '11.5px',
                borderColor: gActiva ? '#fbbf24' : undefined,
                color: gActiva ? '#fbbf24' : undefined,
                background: gActiva ? 'rgba(251, 191, 36, 0.15)' : undefined,
              }}
            >
              {gActiva ? '✓ g(x) activa' : '+ Comparar g(x)'}
            </button>

            <button
              type="button"
              onClick={() => setTecladoAbierto((v) => !v)}
              style={{
                padding: '2px 9px',
                fontSize: '11.5px',
                borderColor: tecladoAbierto ? '#38bdf8' : undefined,
              }}
            >
              {tecladoAbierto ? 'Ocultar teclado' : '⌨ Teclado'}
            </button>
          </div>
        </div>

        {/* Visor de f(x): Fórmula única o Por tramos */}
        {!modoTramos ? (
          <div
            role="textbox"
            aria-label="Pantalla de función f(x)"
            onClick={(e) => manejarClicFilaVisor(e, 'f', expr)}
            style={{
              minHeight: '42px',
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              cursor: 'text',
              padding: '4px 8px',
              borderRadius: '10px',
              border:
                objetivoEfectivo === 'f'
                  ? '1px solid rgba(56, 189, 248, 0.55)'
                  : '1px solid transparent',
              background:
                objetivoEfectivo === 'f'
                  ? 'rgba(56, 189, 248, 0.06)'
                  : 'transparent',
              fontSize: '23px',
              fontFamily: 'KaTeX_Main, Georgia, "Times New Roman", serif',
              letterSpacing: '0.02em',
              lineHeight: 1.4,
            }}
          >
            <span
              style={{
                color: '#38bdf8',
                fontStyle: 'italic',
                marginRight: '10px',
                userSelect: 'none',
              }}
            >
              f(x) =
            </span>

            {objetivoEfectivo === 'f' && cursorSeguro === 0 && (
              <span className="calc-cursor" />
            )}
            {renderizarSegmentoVisor(
              expr,
              0,
              expr.length,
              objetivoEfectivo === 'f' ? cursorSeguro : -1
            )}
            {expr.length === 0 && (
              <span style={{ opacity: 0.35, fontSize: '17px', fontStyle: 'italic' }}>
                0
              </span>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <span
                style={{
                  color: '#38bdf8',
                  fontStyle: 'italic',
                  fontSize: '21px',
                  fontFamily: 'KaTeX_Main, Georgia, "Times New Roman", serif',
                  userSelect: 'none',
                }}
              >
                f(x) =
              </span>

              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  paddingLeft: '10px',
                  borderLeft: '2.5px solid #38bdf8',
                  borderRadius: '6px',
                }}
              >
                {Array.from({ length: cantidad }).map((_, idx) => {
                  const idTramo = `t${idx}`
                  const activo = objetivoEfectivo === idTramo
                  const textoTramo = exprs[idx]

                  return (
                    <div
                      key={idTramo}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '8px',
                        padding: '4px 8px',
                        borderRadius: '8px',
                        border: activo
                          ? '1px solid rgba(56, 189, 248, 0.55)'
                          : '1px solid rgba(148, 163, 184, 0.2)',
                        background: activo
                          ? 'rgba(56, 189, 248, 0.08)'
                          : 'transparent',
                      }}
                    >
                      <div
                        role="textbox"
                        aria-label={`Tramo ${idx + 1}`}
                        onClick={(e) =>
                          manejarClicFilaVisor(e, idTramo, textoTramo)
                        }
                        style={{
                          flex: '1 1 160px',
                          minHeight: '30px',
                          display: 'flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          cursor: 'text',
                          fontSize: '19px',
                          fontFamily:
                            'KaTeX_Main, Georgia, "Times New Roman", serif',
                        }}
                      >
                        {activo && cursorSeguro === 0 && (
                          <span className="calc-cursor" />
                        )}
                        {renderizarSegmentoVisor(
                          textoTramo,
                          0,
                          textoTramo.length,
                          activo ? cursorSeguro : -1
                        )}
                        {textoTramo.length === 0 && (
                          <span style={{ opacity: 0.35, fontSize: '15px' }}>
                            0
                          </span>
                        )}
                      </div>

                      {/* Condición del dominio del tramo */}
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '13px',
                          fontFamily: 'KaTeX_Main, Georgia, serif',
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span style={{ opacity: 0.7 }}>si</span>
                        {idx === 0 && (
                          <>
                            <span style={{ color: '#38bdf8' }}>x</span>
                            <button
                              type="button"
                              onClick={() => {
                                const c = [...cerradosIzq]
                                c[0] = !c[0]
                                onChangeTramosConfig({ ...tramosConfig, cerradosIzq: c })
                              }}
                              style={{ padding: '1px 6px', fontSize: '13px' }}
                            >
                              {cerradosIzq[0] ? '≤' : '<'}
                            </button>
                            <InputCorteTramo
                              value={cortes[0]}
                              ariaLabel="Corte 1"
                              onChange={(num) => {
                                const c = [...cortes]
                                c[0] = num
                                if (c[1] <= num) c[1] = num + 1
                                onChangeTramosConfig({ ...tramosConfig, cortes: c })
                              }}
                            />
                          </>
                        )}

                        {idx === 1 && cantidad === 2 && (
                          <>
                            <span style={{ color: '#38bdf8' }}>x</span>
                            <span>{cerradosIzq[0] ? '>' : '≥'}</span>
                            <span style={{ fontFamily: 'monospace' }}>
                              {cortes[0]}
                            </span>
                          </>
                        )}

                        {idx === 1 && cantidad === 3 && (
                          <>
                            <span style={{ fontFamily: 'monospace' }}>
                              {cortes[0]}
                            </span>
                            <span>{cerradosIzq[0] ? '<' : '≤'}</span>
                            <span style={{ color: '#38bdf8' }}>x</span>
                            <button
                              type="button"
                              onClick={() => {
                                const c = [...cerradosIzq]
                                c[1] = !c[1]
                                onChangeTramosConfig({ ...tramosConfig, cerradosIzq: c })
                              }}
                              style={{ padding: '1px 6px', fontSize: '13px' }}
                            >
                              {cerradosIzq[1] ? '≤' : '<'}
                            </button>
                            <InputCorteTramo
                              value={cortes[1]}
                              ariaLabel="Corte 2"
                              onChange={(num) => {
                                const c = [...cortes]
                                c[1] = num <= c[0] ? c[0] + 1 : num
                                onChangeTramosConfig({ ...tramosConfig, cortes: c })
                              }}
                            />
                          </>
                        )}

                        {idx === 2 && (
                          <>
                            <span style={{ color: '#38bdf8' }}>x</span>
                            <span>{cerradosIzq[1] ? '>' : '≥'}</span>
                            <span style={{ fontFamily: 'monospace' }}>
                              {cortes[1]}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => {
                  const nuevaCant = cantidad === 2 ? 3 : 2
                  if (nuevaCant === 2 && objetivoEfectivo === 't2') {
                    setObjetivo('t1')
                    setCursor(exprs[1].length)
                  }
                  onChangeTramosConfig({ ...tramosConfig, cantidad: nuevaCant })
                }}
                style={{ padding: '2px 9px', fontSize: '11.5px' }}
              >
                {cantidad === 2 ? '+ Agregar 3er tramo' : '− Quitar 3er tramo'}
              </button>
            </div>
          </div>
        )}

        {/* Visor opcional de g(x) */}
        {gActiva && (
          <div
            role="textbox"
            aria-label="Pantalla de función g(x)"
            onClick={(e) => manejarClicFilaVisor(e, 'g', exprG)}
            style={{
              marginTop: '8px',
              minHeight: '38px',
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              cursor: 'text',
              padding: '4px 8px',
              borderRadius: '10px',
              border:
                objetivoEfectivo === 'g'
                  ? '1px solid rgba(251, 191, 36, 0.65)'
                  : '1px solid rgba(251, 191, 36, 0.25)',
              background:
                objetivoEfectivo === 'g'
                  ? 'rgba(251, 191, 36, 0.08)'
                  : 'transparent',
              fontSize: '21px',
              fontFamily: 'KaTeX_Main, Georgia, "Times New Roman", serif',
              letterSpacing: '0.02em',
              lineHeight: 1.4,
            }}
          >
            <span
              style={{
                color: '#fbbf24',
                fontStyle: 'italic',
                marginRight: '10px',
                userSelect: 'none',
              }}
            >
              g(x) =
            </span>

            {objetivoEfectivo === 'g' && cursorSeguro === 0 && (
              <span className="calc-cursor" />
            )}
            {renderizarSegmentoVisor(
              exprG,
              0,
              exprG.length,
              objetivoEfectivo === 'g' ? cursorSeguro : -1
            )}
            {exprG.length === 0 && (
              <span style={{ opacity: 0.35, fontSize: '16px', fontStyle: 'italic' }}>
                0
              </span>
            )}
          </div>
        )}
      </div>

      {tecladoAbierto && (
        <div style={{ padding: '10px 12px 12px' }}>
          {TECLAS_CALCULADORA.map((fila, fIdx) => (
            <div
              key={fIdx}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                gap: '6px',
                marginTop: fIdx > 0 ? '6px' : 0,
              }}
            >
              {fila.map((tecla, tIdx) => (
                <button
                  key={tIdx}
                  type="button"
                  onClick={(e) => manejarTeclaBoton(tecla, e)}
                  style={{
                    ...estiloBoton(tecla.tipo),
                    gridColumn: tecla.span ? `span ${tecla.span}` : undefined,
                  }}
                >
                  {tecla.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const EJEMPLOS_FUNCIONES = [
  { nombre: 'Cúbica', tex: 'x^3 - 3x', expr: 'x^(3) - 3*x' },
  { nombre: 'Racional', tex: '\\frac{2x^2 - 2}{x^2 - 4}', expr: '(2*x^(2) - 2)/(x^(2) - 4)' },
  { nombre: 'Trigonométrica', tex: '\\operatorname{sen}(x) + \\frac{1}{2}\\cos(2x)', expr: 'sen(x) + 0.5*cos(2*x)' },
  { nombre: 'Gaussiana', tex: '4e^{-0.5x^2}', expr: '4 * e^(-0.5 * x^(2))' },
  { nombre: 'Logarítmica', tex: '\\ln(x + 3)', expr: 'ln(x + 3)' },
  {
    nombre: 'A trozos',
    tex: '\\begin{cases} x+2, & x<0 \\\\ x^2-1, & x\\ge 0 \\end{cases}',
    piecewise: {
      cantidad: 2,
      exprs: ['x + 2', 'x^(2) - 1', '3'],
      cortes: [0, 2],
      cerradosIzq: [false, false],
    },
  },
]

const HERRAMIENTAS = [
  { id: 'punto', nombre: 'Punto y Raíces', color: '#22c55e' },
  { id: 'dominioImagen', nombre: 'Dominio e Imagen', color: '#06b6d4' },
  { id: 'limites', nombre: 'Límites', color: '#f97316' },
  { id: 'asintotas', nombre: 'Asíntotas', color: '#fb7185' },
  { id: 'derivadas', nombre: 'Derivadas y Tangente', color: '#38bdf8' },
  { id: 'monotonia', nombre: 'Crecimiento y Decrecimiento', color: '#14b8a6' },
  { id: 'concavidad', nombre: 'Concavidad y Convexidad', color: '#a855f7' },
  { id: 'extremos', nombre: 'Extremos e Inflexión', color: '#eab308' },
  { id: 'integrales', nombre: 'Integrales y Riemann', color: '#10b981' },
  { id: 'taylor', nombre: 'Polinomio de Taylor', color: '#ec4899' },
]

const estiloTarjetaPanel = (color) => ({
  padding: '16px 18px',
  borderRadius: '14px',
  border: `1px solid ${color}`,
  background: 'rgba(148, 163, 184, 0.04)',
  overflow: 'hidden',
})

const MAX_RIEMANN_N = 200
const MAX_TAYLOR_GRADO = 12

// Coeficientes de Taylor por Cauchy (DFT sobre un círculo complejo de radio r).
// Prueba radios decrecientes hasta que los coeficientes de alta frecuencia sean ~0
// (señal de que r está dentro del radio de convergencia).
function coeficientesTaylorComplejos(pieza, c, grado, rMax) {
  if (!(rMax > 0) || !Number.isFinite(rMax)) return null
  const M = Math.max(512, 8 * grado)
  const mitad = Math.floor(M / 2)
  const cuarto = Math.floor(M / 4)
  const cosT = new Float64Array(M)
  const sinT = new Float64Array(M)
  for (let j = 0; j < M; j++) {
    cosT[j] = Math.cos((2 * Math.PI * j) / M)
    sinT[j] = Math.sin((2 * Math.PI * j) / M)
  }

  let valorCentro
  try {
    valorCentro = pieza.comp.evaluate({ x: c })
  } catch {
    return null
  }
  if (typeof valorCentro !== 'number' || !Number.isFinite(valorCentro)) return null

  let candidatoAnterior = null
  for (let intento = 0; intento < 32; intento++) {
    const r = rMax * Math.pow(0.78, intento)
    const re = new Float64Array(M)
    const im = new Float64Array(M)
    let ok = true

    try {
      for (let j = 0; j < M; j++) {
        const fz = pieza.comp.evaluate({ x: complex(c + r * cosT[j], r * sinT[j]) })
        const fre = typeof fz === 'number' ? fz : fz?.re
        const fim = typeof fz === 'number' ? 0 : fz?.im
        if (!Number.isFinite(fre) || !Number.isFinite(fim)) { ok = false; break }
        re[j] = fre
        im[j] = fim
      }
    } catch {
      return null
    }
    if (!ok) continue

    const ck = new Float64Array(mitad + 1)
    for (let k = 0; k <= mitad; k++) {
      let s = 0
      for (let j = 0; j < M; j++) {
        const idx = (j * k) % M
        s += re[j] * cosT[idx] + im[j] * sinT[idx]
      }
      ck[k] = s / M
    }

    let bajo = 0
    let alto = 0
    for (let k = 0; k < cuarto; k++) bajo = Math.max(bajo, Math.abs(ck[k]))
    for (let k = cuarto; k <= mitad; k++) alto = Math.max(alto, Math.abs(ck[k]))
    if (alto > 1e-9 * bajo) continue
    if (Math.abs(ck[0] - valorCentro) > 1e-8 * Math.max(1, Math.abs(valorCentro), bajo)) continue
    if (pieza.compD1) {
      try {
        const derivadaCentro = pieza.compD1.evaluate({ x: c })
        if (
          typeof derivadaCentro === 'number' &&
          Number.isFinite(derivadaCentro) &&
          Math.abs(ck[1] - derivadaCentro * r) >
            1e-7 * Math.max(Math.abs(ck[1]), Math.abs(derivadaCentro * r)) +
              1e-12 * Math.max(1, bajo)
        ) continue
      } catch {
        continue
      }
    }
    if (grado >= 2 && pieza.compD2) {
      try {
        const segundaCentro = pieza.compD2.evaluate({ x: c })
        if (
          typeof segundaCentro === 'number' &&
          Number.isFinite(segundaCentro) &&
          Math.abs(ck[2] - (segundaCentro * r * r) / 2) >
            1e-7 * Math.max(Math.abs(ck[2]), Math.abs((segundaCentro * r * r) / 2)) +
              1e-12 * Math.max(1, bajo)
        ) continue
      } catch {
        continue
      }
    }

    const candidatoActual = {
      radio: r,
      coeficientes: Array.from({ length: grado + 1 }, (_, k) => ck[k]),
    }
    if (candidatoAnterior) {
      let consistente = true
      let escalaRadio = 1
      const razonRadios = r / candidatoAnterior.radio
      for (let k = 0; k <= Math.min(grado, cuarto - 1); k++) {
        if (k > 0) escalaRadio *= razonRadios
        const esperado = candidatoAnterior.coeficientes[k] * escalaRadio
        const tolerancia =
          1e-7 * Math.max(Math.abs(esperado), Math.abs(candidatoActual.coeficientes[k])) +
          1e-12 * Math.max(1, bajo)
        if (Math.abs(candidatoActual.coeficientes[k] - esperado) > tolerancia) {
          consistente = false
          break
        }
      }
      if (consistente) return candidatoAnterior
    }
    candidatoAnterior = candidatoActual
  }
  return candidatoAnterior
}

function coeficientesTaylorSimbolicos(expresion, centro, grado) {
  try {
    let nodo = parse(normalizarExpresion(expresion))
    const coeficientes = []
    let factorialK = 1
    for (let k = 0; k <= grado; k++) {
      const valor = nodo.compile().evaluate({ x: centro })
      if (typeof valor !== 'number' || !Number.isFinite(valor)) return null
      coeficientes.push(valor / factorialK)
      if (k < grado) {
        nodo = derivative(nodo, 'x')
        factorialK *= k + 1
      }
    }
    return coeficientes
  } catch {
    return null
  }
}

export default function Calculus1D() {
  const [expr, setExpr] = useEstadoPersistente('calc-expr', 'x^(3) - 3*x')
  const [modoTramos, setModoTramos] = useEstadoPersistente('calc-modo-tramos', false)
  const [tramosConfig, setTramosConfig] = useEstadoPersistente('calc-tramos-cfg', {
    cantidad: 2,
    exprs: ['x + 2', 'x^(2) - 1', '3'],
    cortes: [0, 2],
    cerradosIzq: [false, false],
  })
  const [gActiva, setGActiva] = useEstadoPersistente('calc-g-activa', false)
  const [exprG, setExprG] = useEstadoPersistente('calc-expr-g', 'x')

  const [versionExpr, setVersionExpr] = useState(0)
  const [ejes, setEjes] = useEstadoPersistente('calc-ejes', {
    x: { min: -10, max: 10 },
    y: { min: -10, max: 10 },
  })
  const [vistaKey, setVistaKey] = useState(0)
  const [activas, setActivas] = useEstadoPersistente('calc-herramientas', {
    punto: true,
    dominioImagen: false,
    limites: false,
    asintotas: false,
    derivadas: false,
    monotonia: false,
    concavidad: false,
    extremos: false,
    integrales: false,
    taylor: false,
  })

  const [liveViewport, setLiveViewport] = useState([
    ejes.x.min,
    ejes.x.max,
    ejes.y.min,
    ejes.y.max,
  ])
  const [liveXMin, liveXMax, liveYMin, liveYMax] = liveViewport

  const [puntoSeleccionadoId, setPuntoSeleccionadoId] = useState(null)
  const boundsRef = useRef({
    x: [ejes.x.min, ejes.x.max],
    y: [ejes.y.min, ejes.y.max],
  })

  // Controles persistentes de herramientas
  const [x0, setX0] = useEstadoPersistente('calc-x0', 1)
  const [limA, setLimA] = useEstadoPersistente('calc-limA', 2)
  const [limDelta, setLimDelta] = useEstadoPersistente('calc-limDelta', 0.6)
  const [verAsintotasGrafico, setVerAsintotasGrafico] = useEstadoPersistente('calc-verAsint', true)
  const [verNormal, setVerNormal] = useEstadoPersistente('calc-verNormal', true)
  const [verF1, setVerF1] = useEstadoPersistente('calc-verF1', false)
  const [verF2, setVerF2] = useEstadoPersistente('calc-verF2', false)
  const [intA, setIntA] = useEstadoPersistente('calc-intA', -1)
  const [intB, setIntB] = useEstadoPersistente('calc-intB', 2)
  const [intAInf, setIntAInf] = useEstadoPersistente('calc-intAInf', false)
  const [intBInf, setIntBInf] = useEstadoPersistente('calc-intBInf', false)
  const [riemannN, setRiemannN] = useEstadoPersistente('calc-riemannN', 24)
  const [riemannTipo, setRiemannTipo] = useEstadoPersistente('calc-riemannTipo', 'medio')
  const [riemannModo, setRiemannModo] = useEstadoPersistente('calc-riemannModo', 'eje')
  const [taylorC, setTaylorC] = useEstadoPersistente('calc-taylorC', 0)
  const [taylorGrado, setTaylorGrado] = useEstadoPersistente('calc-taylorGrado', 3)

  const toggleHerramienta = (id) => {
    setActivas((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  // Compilación de f(x) única
  const compilado = useMemo(() => compilarExpresion(expr), [expr])
  const [ultimaValida, setUltimaValida] = useState(null)
  if (compilado.resultado && compilado.resultado !== ultimaValida) {
    setUltimaValida(compilado.resultado)
  }
  const analisisUnica = compilado.resultado ?? ultimaValida ?? SIN_ANALISIS

  // Compilación de los 3 posibles tramos de f(x)
  const compTramo0 = useMemo(() => compilarExpresion(tramosConfig.exprs[0]), [tramosConfig.exprs])
  const compTramo1 = useMemo(() => compilarExpresion(tramosConfig.exprs[1]), [tramosConfig.exprs])
  const compTramo2 = useMemo(() => compilarExpresion(tramosConfig.exprs[2]), [tramosConfig.exprs])
  const [ultimosTramos, setUltimosTramos] = useState([null, null, null])
  if (
    (compTramo0.resultado && compTramo0.resultado !== ultimosTramos[0]) ||
    (compTramo1.resultado && compTramo1.resultado !== ultimosTramos[1]) ||
    (compTramo2.resultado && compTramo2.resultado !== ultimosTramos[2])
  ) {
    setUltimosTramos([
      compTramo0.resultado ?? ultimosTramos[0],
      compTramo1.resultado ?? ultimosTramos[1],
      compTramo2.resultado ?? ultimosTramos[2],
    ])
  }
  const analisisTramos = useMemo(
    () => [
      compTramo0.resultado ?? ultimosTramos[0] ?? SIN_ANALISIS,
      compTramo1.resultado ?? ultimosTramos[1] ?? SIN_ANALISIS,
      compTramo2.resultado ?? ultimosTramos[2] ?? SIN_ANALISIS,
    ],
    [compTramo0.resultado, compTramo1.resultado, compTramo2.resultado, ultimosTramos]
  )

  // Compilación de g(x)
  const compiladoG = useMemo(() => compilarExpresion(exprG), [exprG])
  const [ultimaValidaG, setUltimaValidaG] = useState(null)
  if (compiladoG.resultado && compiladoG.resultado !== ultimaValidaG) {
    setUltimaValidaG(compiladoG.resultado)
  }
  const analisisG = compiladoG.resultado ?? ultimaValidaG ?? SIN_ANALISIS

  const estadoCompilacion = modoTramos
    ? compTramo0.estado === 'incompleta' ||
      compTramo1.estado === 'incompleta' ||
      (tramosConfig.cantidad === 3 && compTramo2.estado === 'incompleta')
      ? 'incompleta'
      : 'valida'
    : compilado.estado

  const analisisExpr = modoTramos ? analisisTramos[0] : analisisUnica

  const analXMin = -60
  const analXMax = 60
  const muestrasAnalisis = 6000

  const liveYSpan = Math.max(10, liveYMax - liveYMin)
  const limiteVertical = Math.max(liveYSpan * 30, 1200)

  const obtenerIndiceTramo = (x) => {
    const { cantidad, cortes, cerradosIzq } = tramosConfig
    const enTramo0 = cerradosIzq[0] ? x <= cortes[0] : x < cortes[0]
    if (enTramo0) return 0
    if (cantidad === 2) return 1
    const enTramo1 = cerradosIzq[1] ? x <= cortes[1] : x < cortes[1]
    return enTramo1 ? 1 : 2
  }

  // Evaluación pura de f(x) para análisis
  const evalFRaw = (x) => {
    if (!modoTramos) {
      if (analisisUnica.error) return NaN
      try {
        const res = analisisUnica.comp.evaluate({ x })
        return typeof res === 'number' ? res : NaN
      } catch {
        return NaN
      }
    }
    const idx = obtenerIndiceTramo(x)
    const pieza = analisisTramos[idx]
    if (!pieza || pieza.error) return NaN
    try {
      const res = pieza.comp.evaluate({ x })
      return typeof res === 'number' ? res : NaN
    } catch {
      return NaN
    }
  }

  const evalPieza = (pieza, x) => {
    if (!pieza || pieza.error) return NaN
    try {
      const res = pieza.comp.evaluate({ x })
      return typeof res === 'number' ? res : NaN
    } catch {
      return NaN
    }
  }

  const evalD1DePieza = (pieza, x) => {
    if (!pieza || pieza.error) return NaN
    if (pieza.compD1) {
      try {
        const res = pieza.compD1.evaluate({ x })
        return typeof res === 'number' && Number.isFinite(res) ? res : NaN
      } catch {
        return NaN
      }
    }
    const h = 1e-6
    const y = (evalPieza(pieza, x + h) - evalPieza(pieza, x - h)) / (2 * h)
    return Number.isFinite(y) ? y : NaN
  }

  const evalD2DePieza = (pieza, x) => {
    if (!pieza || pieza.error) return NaN
    if (pieza.compD2) {
      try {
        const res = pieza.compD2.evaluate({ x })
        return typeof res === 'number' && Number.isFinite(res) ? res : NaN
      } catch {
        return NaN
      }
    }
    const h = 1e-5
    const y =
      (evalPieza(pieza, x + h) -
        2 * evalPieza(pieza, x) +
        evalPieza(pieza, x - h)) /
      (h * h)
    return Number.isFinite(y) ? y : NaN
  }

  const evalD1Raw = (x) => {
    if (!modoTramos) return evalD1DePieza(analisisUnica, x)
    const cortesActivos = tramosConfig.cortes.slice(0, tramosConfig.cantidad - 1)
    for (const c of cortesActivos) {
      if (Math.abs(x - c) < 1e-7) {
        const yIzq = evalFRaw(c - 1e-7)
        const yDer = evalFRaw(c + 1e-7)
        if (!Number.isFinite(yIzq) || !Number.isFinite(yDer) || Math.abs(yIzq - yDer) > 1e-4) {
          return NaN
        }
        const dIzq = evalD1DePieza(analisisTramos[obtenerIndiceTramo(c - 1e-5)], c - 1e-6)
        const dDer = evalD1DePieza(analisisTramos[obtenerIndiceTramo(c + 1e-5)], c + 1e-6)
        if (!Number.isFinite(dIzq) || !Number.isFinite(dDer) || Math.abs(dIzq - dDer) > 1e-3) {
          return NaN
        }
        return (dIzq + dDer) / 2
      }
    }
    return evalD1DePieza(analisisTramos[obtenerIndiceTramo(x)], x)
  }

  const evalD2Raw = (x) => {
    if (!modoTramos) return evalD2DePieza(analisisUnica, x)
    const cortesActivos = tramosConfig.cortes.slice(0, tramosConfig.cantidad - 1)
    if (cortesActivos.some((c) => Math.abs(x - c) < 1e-6)) return NaN
    return evalD2DePieza(analisisTramos[obtenerIndiceTramo(x)], x)
  }

  // Evaluación pura de g(x)
  const evalGRaw = (x) => {
    if (!gActiva || analisisG.error) return NaN
    try {
      const res = analisisG.comp.evaluate({ x })
      return typeof res === 'number' ? res : NaN
    } catch {
      return NaN
    }
  }

  // Evaluaciones recortadas al borde visible solo para trazar curvas sin que Mafs corte ramas
  const evalFGrafico = (x) => {
    const res = evalFRaw(x)
    if (!Number.isFinite(res)) {
      return Number.isNaN(res) ? NaN : res > 0 ? limiteVertical : -limiteVertical
    }
    if (Math.abs(res) > limiteVertical) {
      return res > 0 ? limiteVertical : -limiteVertical
    }
    return res
  }

  const evalGGrafico = (x) => {
    const res = evalGRaw(x)
    if (!Number.isFinite(res)) {
      return Number.isNaN(res) ? NaN : res > 0 ? limiteVertical : -limiteVertical
    }
    if (Math.abs(res) > limiteVertical) {
      return res > 0 ? limiteVertical : -limiteVertical
    }
    return res
  }

  const evalD1Grafico = (x) => {
    const res = evalD1Raw(x)
    if (!Number.isFinite(res)) return NaN
    if (Math.abs(res) > limiteVertical) {
      return res > 0 ? limiteVertical : -limiteVertical
    }
    return res
  }

  const evalD2Grafico = (x) => {
    const res = evalD2Raw(x)
    if (!Number.isFinite(res)) return NaN
    if (Math.abs(res) > limiteVertical) {
      return res > 0 ? limiteVertical : -limiteVertical
    }
    return res
  }

  const evalF = (x) => {
    const res = evalFRaw(x)
    if (!Number.isFinite(res) || Math.abs(res) > limiteVertical) return NaN
    return res
  }

  const evalG = (x) => {
    const res = evalGRaw(x)
    if (!Number.isFinite(res) || Math.abs(res) > limiteVertical) return NaN
    return res
  }

  const cortesTramosActivos = useMemo(
    () =>
      modoTramos
        ? tramosConfig.cortes.slice(0, tramosConfig.cantidad - 1).sort((a, b) => a - b)
        : [],
    [modoTramos, tramosConfig.cortes, tramosConfig.cantidad]
  )

  // Puntos de salto en funciones a trozos para dibujar círculos llenos/huecos
  const saltosTramos = useMemo(() => {
    if (!modoTramos) return []
    const lista = []
    const { cantidad, cortes, cerradosIzq } = tramosConfig

    for (let i = 0; i < cantidad - 1; i++) {
      const c = cortes[i]
      const yIzq = evalPieza(analisisTramos[i], c)
      const yDer = evalPieza(analisisTramos[i + 1], c)
      const cerradoIzq = cerradosIzq[i]

      if (Number.isFinite(yIzq) && Number.isFinite(yDer) && Math.abs(yIzq - yDer) > 1e-4) {
        lista.push({
          x: c,
          yCerrado: cerradoIzq ? yIzq : yDer,
          yAbierto: cerradoIzq ? yDer : yIzq,
        })
      }
    }
    return lista
  }, [modoTramos, tramosConfig, analisisTramos])

  // Asíntotas fijas para los paneles
  const asintotas = useMemo(() => {
    if (analisisExpr.error && !modoTramos) {
      return { verticales: [], horizontales: [], oblicuas: [] }
    }
    const res = detectarAsintotas(evalFRaw, analXMin, analXMax)
    // Filtrar falsos positivos en cortes de tramos
    res.verticales = res.verticales.filter(
      (v) => !cortesTramosActivos.some((c) => Math.abs(v - c) < 1e-3)
    )
    return res
  }, [analisisExpr, modoTramos, tramosConfig, analisisTramos, analXMin, analXMax, cortesTramosActivos])

  const asintotasG = useMemo(() => {
    if (!gActiva || analisisG.error) {
      return { verticales: [], horizontales: [], oblicuas: [] }
    }
    return detectarAsintotas(evalGRaw, analXMin, analXMax)
  }, [gActiva, analisisG, analXMin, analXMax])

  // Asíntotas en todo el rango visible + análisis (solo para cortar ramas al dibujar)
  const verticalesGrafico = useMemo(() => {
    if (analisisExpr.error && !modoTramos) return []
    const rMin = liveXMin
    const rMax = liveXMax
    if (rMin >= analXMin && rMax <= analXMax) {
      return asintotas.verticales.filter((v) => v >= rMin && v <= rMax)
    }
    return detectarAsintotas(evalFRaw, rMin, rMax).verticales.filter(
      (v) => !cortesTramosActivos.some((c) => Math.abs(v - c) < 1e-3)
    )
  }, [analisisExpr, modoTramos, analXMin, analXMax, liveXMin, liveXMax, asintotas.verticales, cortesTramosActivos])

  const verticalesGraficoG = useMemo(() => {
    if (!gActiva || analisisG.error) return []
    const rMin = liveXMin
    const rMax = liveXMax
    if (rMin >= analXMin && rMax <= analXMax) {
      return asintotasG.verticales.filter((v) => v >= rMin && v <= rMax)
    }
    return detectarAsintotas(evalGRaw, rMin, rMax).verticales
  }, [gActiva, analisisG, analXMin, analXMax, liveXMin, liveXMax, asintotasG.verticales])

  const ramasContinuas = useMemo(() => {
    const rMin = liveXMin
    const rMax = liveXMax
    const rupturas = [...verticalesGrafico, ...cortesTramosActivos]
      .filter((v) => v > rMin && v < rMax)
      .sort((a, b) => a - b)
      .filter((v, idx, arr) => idx === 0 || Math.abs(v - arr[idx - 1]) > 1e-5)

    if (rupturas.length === 0) {
      return [[rMin, rMax]]
    }

    const eps = Math.max((liveXMax - liveXMin) * 1e-5, 1e-6)
    const cortes = [rMin, ...rupturas, rMax]
    const ramas = []

    for (let i = 0; i < cortes.length - 1; i++) {
      const a = i === 0 ? cortes[i] : cortes[i] + eps
      const b = i === cortes.length - 2 ? cortes[i + 1] : cortes[i + 1] - eps
      if (b > a) ramas.push([a, b])
    }
    return ramas
  }, [verticalesGrafico, cortesTramosActivos, analXMin, analXMax, liveXMin, liveXMax])

  const ramasContinuasG = useMemo(() => {
    if (!gActiva || analisisG.error) return []
    const rMin = liveXMin
    const rMax = liveXMax
    const polos = verticalesGraficoG
      .filter((v) => v > rMin && v < rMax)
      .sort((a, b) => a - b)

    if (polos.length === 0) {
      return [[rMin, rMax]]
    }

    const eps = Math.max((liveXMax - liveXMin) * 1e-5, 1e-6)
    const cortes = [rMin, ...polos, rMax]
    const ramas = []

    for (let i = 0; i < cortes.length - 1; i++) {
      const a = i === 0 ? cortes[i] : cortes[i] + eps
      const b = i === cortes.length - 2 ? cortes[i + 1] : cortes[i + 1] - eps
      if (b > a) ramas.push([a, b])
    }
    return ramas
  }, [gActiva, analisisG, verticalesGraficoG, analXMin, analXMax, liveXMin, liveXMax])

  const periodoFuncion = useMemo(() => {
    if (
      !(activas.punto || activas.monotonia || activas.concavidad || activas.extremos) ||
      (analisisExpr.error && !modoTramos)
    ) {
      return null
    }
    return analizarParidadYPeriodicidad(evalFRaw).periodo
  }, [
    activas.punto,
    activas.monotonia,
    activas.concavidad,
    activas.extremos,
    analisisExpr,
    modoTramos,
    tramosConfig,
    analisisTramos,
  ])

  const raices = useMemo(() => {
    if (!activas.punto || (analisisExpr.error && !modoTramos)) return []
    const xMin = periodoFuncion ? 0 : analXMin
    const xMax = periodoFuncion ? periodoFuncion : analXMax
    if (xMax <= xMin) return []
    const encontradas = encontrarCeros(
      evalFRaw,
      xMin,
      xMax,
      periodoFuncion
        ? Math.max(4000, Math.ceil(periodoFuncion * 120))
        : muestrasAnalisis,
      asintotas.verticales.filter((x) => x >= xMin && x <= xMax)
    )
    // Incluir también raíces exactas que caigan justo en un corte de tramo
    for (const c of cortesTramosActivos.filter((x) => x >= xMin && x <= xMax)) {
      const yc = evalFRaw(c)
      const yIzq = evalFRaw(c - 1e-5)
      const yDer = evalFRaw(c + 1e-5)
      if (
        Number.isFinite(yc) &&
        Number.isFinite(yIzq) &&
        Number.isFinite(yDer) &&
        Math.abs(yc) < 1e-9 &&
        Math.abs(yIzq) < 1e-2 &&
        Math.abs(yDer) < 1e-2
      ) {
        if (!encontradas.some((r) => Math.abs(r - c) < 1e-4)) {
          encontradas.push(c)
        }
      }
    }
    const ordenadas = encontradas
      .map((x) => ajustarValorSimple(x, 1e-5, true))
      .filter((x) => !periodoFuncion || x < periodoFuncion - 1e-8)
      .sort((a, b) => a - b)
    return periodoFuncion
      ? ordenadas
      : ordenadas.sort((a, b) => Math.abs(a) - Math.abs(b))
  }, [
    activas.punto,
    analisisExpr,
    modoTramos,
    tramosConfig,
    analisisTramos,
    analXMin,
    analXMax,
    periodoFuncion,
    muestrasAnalisis,
    asintotas.verticales,
    cortesTramosActivos,
  ])

  const raicesGrafico = useMemo(() => {
    if (!activas.punto || raices.length === 0) return []
    if (!periodoFuncion) {
      return raices
        .filter((x) => x >= liveXMin && x <= liveXMax)
        .slice(0, 60)
        .map((x) => ({ x, indice: raices.indexOf(x), replica: 0 }))
    }
    const puntos = []
    for (let indice = 0; indice < raices.length && puntos.length < 60; indice++) {
      const raiz = raices[indice]
      const kMin = Math.ceil((liveXMin - raiz) / periodoFuncion)
      const kMax = Math.floor((liveXMax - raiz) / periodoFuncion)
      for (let k = kMin; k <= kMax && puntos.length < 60; k++) {
        puntos.push({ x: raiz + k * periodoFuncion, indice, replica: k })
      }
    }
    return puntos.sort((a, b) => a.x - b.x)
  }, [activas.punto, raices, periodoFuncion, liveXMin, liveXMax])

  // Intersecciones f(x) = g(x)
  const intersecciones = useMemo(() => {
    if (!gActiva || analisisG.error || (analisisExpr.error && !modoTramos)) return []
    const polosTodos = [...asintotas.verticales, ...asintotasG.verticales]
    const xs = encontrarCeros(
      (x) => evalFRaw(x) - evalGRaw(x),
      analXMin,
      analXMax,
      1200,
      polosTodos
    )
    return xs
      .map((x) => {
        const yf = evalFRaw(x)
        const yg = evalGRaw(x)
        if (!Number.isFinite(yf) || !Number.isFinite(yg) || Math.abs(yf - yg) > 1e-3) {
          return null
        }
        return [x, (yf + yg) / 2]
      })
      .filter(Boolean)
  }, [gActiva, analisisG, analisisExpr, modoTramos, tramosConfig, analisisTramos, analXMin, analXMax, asintotas.verticales, asintotasG.verticales])

  const infoLimite = useMemo(() => {
    if (!activas.limites || (analisisExpr.error && !modoTramos)) return null
    return analizarLimite(evalFRaw, limA)
  }, [activas.limites, analisisExpr, modoTramos, tramosConfig, analisisTramos, limA])

  const dominioImagenDatos = useMemo(() => {
    const necesitaDominio =
      activas.dominioImagen ||
      activas.monotonia ||
      activas.concavidad ||
      activas.extremos
    if (!necesitaDominio || (analisisExpr.error && !modoTramos)) return null
    return analizarDominioEImagen(
      evalFRaw,
      analXMin,
      analXMax,
      asintotas.verticales,
      asintotas.horizontales,
      cortesTramosActivos
    )
  }, [
    activas.dominioImagen,
    activas.monotonia,
    activas.concavidad,
    activas.extremos,
    analisisExpr,
    modoTramos,
    tramosConfig,
    analisisTramos,
    analXMin,
    analXMax,
    asintotas,
    cortesTramosActivos,
  ])

  const extremos = useMemo(() => {
    const necesita = activas.extremos || activas.monotonia || activas.concavidad
    if (!necesita || (analisisExpr.error && !modoTramos)) {
      return { maximos: [], minimos: [], inflexiones: [], criticos: [] }
    }
    const estaEnDominio = (x) =>
      !dominioImagenDatos ||
      dominioImagenDatos.intervalosDominio.some(
        (dom) =>
          x >= dom.a - 1e-5 &&
          x <= dom.b + 1e-5 &&
          !(dom.abiertoIzq && Math.abs(x - dom.a) < 1e-5) &&
          !(dom.abiertoDer && Math.abs(x - dom.b) < 1e-5)
      )
    const excluir = [...asintotas.verticales, ...cortesTramosActivos]
    const xAnalMin = periodoFuncion ? 0 : analXMin
    const xAnalMax = periodoFuncion ? periodoFuncion : analXMax
    const criticosNoSuaves = detectarCortesNoSuaves(
      evalD1Raw,
      evalFRaw,
      xAnalMin,
      xAnalMax,
      muestrasAnalisis,
      excluir
    )
    const criticosEncontrados = encontrarCeros(
      evalD1Raw,
      xAnalMin,
      xAnalMax,
      muestrasAnalisis,
      excluir
    )
      .concat(criticosNoSuaves)
      .sort((a, b) => a - b)
      .map((x) => ajustarValorSimple(x, 1e-5, true))
      .filter(
        (x, i, xs) =>
          estaEnDominio(x) &&
          (i === 0 || Math.abs(x - xs[i - 1]) > 1e-4)
      )
    const h = 1e-3
    const criticos = criticosEncontrados.filter((xc) => {
      const izq = evalD1Raw(xc - h)
      const der = evalD1Raw(xc + h)
      return (
        Number.isFinite(izq) &&
        Number.isFinite(der) &&
        izq * der < 0 &&
        Math.abs(izq) > 1e-9 &&
        Math.abs(der) > 1e-9
      )
    })
    const maximos = []
    const minimos = []

    for (const xc of criticos) {
      const yc = evalFRaw(xc)
      const d2 = evalD2Raw(xc)
      const dIzq = evalD1Raw(xc - h)
      const dDer = evalD1Raw(xc + h)
      if (!Number.isFinite(yc)) continue
      if (dIzq > 0 && dDer < 0) maximos.push([xc, yc])
      else if (dIzq < 0 && dDer > 0) minimos.push([xc, yc])
      else if (Number.isFinite(d2) && d2 < -1e-4) maximos.push([xc, yc])
      else if (Number.isFinite(d2) && d2 > 1e-4) minimos.push([xc, yc])
    }

    // Detectar también extremos en vértices continuos de funciones a trozos
    for (const c of cortesTramosActivos) {
      if (!estaEnDominio(c)) continue
      const yc = evalFRaw(c)
      const yIzq = evalFRaw(c - 1e-4)
      const yDer = evalFRaw(c + 1e-4)
      if (!Number.isFinite(yc) || !Number.isFinite(yIzq) || !Number.isFinite(yDer)) continue
      if (Math.abs(yc - yIzq) < 0.05 && Math.abs(yc - yDer) < 0.05) {
        if (yc > yIzq && yc > yDer && !maximos.some(([x]) => Math.abs(x - c) < 1e-3)) {
          maximos.push([c, yc])
        } else if (yc < yIzq && yc < yDer && !minimos.some(([x]) => Math.abs(x - c) < 1e-3)) {
          minimos.push([c, yc])
        }
      }
    }

    const candInf = encontrarCeros(
      evalD2Raw,
      xAnalMin,
      xAnalMax,
      muestrasAnalisis,
      excluir
    )
      .concat(
        detectarCortesNoSuaves(
          evalD2Raw,
          evalFRaw,
          xAnalMin,
          xAnalMax,
          muestrasAnalisis,
          excluir
        )
      )
      .sort((a, b) => a - b)
      .map((x) => ajustarValorSimple(x, 1e-5, true))
      .filter(
        (x, i, xs) =>
          estaEnDominio(x) &&
          (i === 0 || Math.abs(x - xs[i - 1]) > 1e-4)
      )
    const inflexiones = []
    for (const xi of candInf) {
      const yi = evalFRaw(xi)
      const izq = evalD2Raw(xi - h)
      const der = evalD2Raw(xi + h)
      if (
        Number.isFinite(yi) &&
        Number.isFinite(izq) &&
        Number.isFinite(der) &&
        izq * der < 0 &&
        Math.abs(izq) > 1e-9 &&
        Math.abs(der) > 1e-9
      ) {
        inflexiones.push([xi, yi])
      }
    }

    return {
      maximos: maximos.sort((a, b) => a[0] - b[0]),
      minimos: minimos.sort((a, b) => a[0] - b[0]),
      inflexiones,
      criticos,
    }
  }, [
    activas.extremos,
    activas.monotonia,
    activas.concavidad,
    analisisExpr,
    modoTramos,
    tramosConfig,
    analisisTramos,
    analXMin,
    analXMax,
    muestrasAnalisis,
    periodoFuncion,
    asintotas.verticales,
    cortesTramosActivos,
    dominioImagenDatos,
  ])

  const evaluarSignoEnSubintervalo = (
    evalDerivRaw,
    a,
    b,
    xMin = analXMin,
    xMax = analXMax
  ) => {
    const ancho = b - a
    const candidatos = [0.15, 0.35, 0.5, 0.65, 0.85].map(
      (fraccion) => a + ancho * fraccion
    )
    if (Math.abs(a - xMin) < 1e-4) {
      candidatos.push(...[-4.5, -1.5, -0.4, 0.4, 1.5, 4.5].map((d) => a + Math.abs(d)))
    }
    if (Math.abs(b - xMax) < 1e-4) {
      candidatos.push(...[-4.5, -1.5, -0.4, 0.4, 1.5, 4.5].map((d) => b - Math.abs(d)))
    }

    for (const xp of candidatos) {
      if (xp <= a || xp >= b) continue
      const y = evalFRaw(xp)
      const d = evalDerivRaw(xp)
      if (Number.isFinite(y) && Number.isFinite(d) && Math.abs(d) > 1e-12) {
        return d
      }
    }
    return NaN
  }

  const clasificarIntervalosPorDominio = (evalDerivRaw, puntosCambio) => {
    const dominios =
      dominioImagenDatos?.intervalosDominio ?? [
        { a: analXMin, b: analXMax, infIzq: true, infDer: true },
      ]
    const rupturas = [...asintotas.verticales, ...cortesTramosActivos]
    const positivos = []
    const negativos = []

    for (const dominio of dominios) {
      const cortes = [
        dominio.a,
        ...puntosCambio,
        ...rupturas,
        dominio.b,
      ]
        .filter((x) => x >= dominio.a && x <= dominio.b)
        .sort((a, b) => a - b)
        .filter((x, i, xs) => i === 0 || Math.abs(x - xs[i - 1]) > 1e-4)
      const positivosDominio = []
      const negativosDominio = []

      for (let i = 0; i < cortes.length - 1; i++) {
        const a = cortes[i]
        const b = cortes[i + 1]
        const signo = evaluarSignoEnSubintervalo(
          evalDerivRaw,
          a,
          b,
          dominio.a,
          dominio.b
        )
        if (!Number.isFinite(signo) || Math.abs(signo) <= 1e-12) continue

        const lista = signo > 0 ? positivosDominio : negativosDominio
        const anterior = lista[lista.length - 1]
        if (
          anterior &&
          Math.abs(anterior[1] - a) < 1e-4 &&
          !rupturas.some((x) => Math.abs(x - a) < 1e-3)
        ) {
          anterior[1] = b
        } else {
          lista.push([a, b])
        }
      }

      positivos.push(...positivosDominio)
      negativos.push(...negativosDominio)
    }

    return { positivos, negativos }
  }

  const intervalosPeriodicosTex = (intervalos) => {
    if (!periodoFuncion || intervalos.length === 0) return null
    const uni = fusionarIntervalos(intervalos)
      .map(([a, b]) => `\\left(${formatearExacto(a).tex},\\, ${formatearExacto(b).tex}\\right)`)
      .join(' \\cup ')
    return `${uni} + ${formatearPeriodoKTex(periodoFuncion)},\\; k \\in \\mathbb{Z}`
  }

  const formatearPuntosPeriodicosTex = (puntos) =>
    puntos
      .map(([x, y]) => {
        const xFmt = formatearExacto(x)
        const yFmt = formatearExacto(y)
        const repeticion = periodoFuncion
          ? ` + ${formatearPeriodoKTex(periodoFuncion)}`
          : ''
        return `\\left(${xFmt.tex}${repeticion},\\, ${yFmt.tex}\\right)`
      })
      .join(',\\; ') +
    (periodoFuncion && puntos.length > 0 ? ',\\; k \\in \\mathbb{Z}' : '')

  const operadorDominioImagen = (intervalos, incluirImagen = false) => {
    const formatos = []
    for (const intervalo of intervalos) {
      if (incluirImagen) {
        if (Number.isFinite(intervalo.lo)) formatos.push(formatearExacto(intervalo.lo))
        if (Number.isFinite(intervalo.hi)) formatos.push(formatearExacto(intervalo.hi))
      } else {
        if (!intervalo.infIzq) formatos.push(formatearExacto(intervalo.a))
        if (!intervalo.infDer) formatos.push(formatearExacto(intervalo.b))
      }
    }
    return operadorIgualdad(...formatos)
  }

  let monotoniaDatos = { creciente: [], decreciente: [] }
  if (activas.monotonia && !(analisisExpr.error && !modoTramos)) {
    const intervalos = clasificarIntervalosPorDominio(
      evalD1Raw,
      extremos.criticos
    )
    monotoniaDatos = {
      creciente: intervalos.positivos,
      decreciente: intervalos.negativos,
    }
  }

  let concavidadDatos = { haciaArriba: [], haciaAbajo: [] }
  if (activas.concavidad && !(analisisExpr.error && !modoTramos)) {
    const intervalos = clasificarIntervalosPorDominio(
      evalD2Raw,
      extremos.inflexiones.map(([x]) => x)
    )
    concavidadDatos = {
      haciaArriba: intervalos.positivos,
      haciaAbajo: intervalos.negativos,
    }
  }

  const calcularIntervalosVisibles = (
    evalDerivRaw,
    min,
    max,
    rupturasOverride = null
  ) => {
    if (!(max > min)) return { positivos: [], negativos: [] }
    const rupturas = (
      rupturasOverride ?? [...verticalesGrafico, ...cortesTramosActivos]
    ).filter((x) => x > min && x < max)
    const muestras = Math.min(8000, Math.max(1200, Math.ceil((max - min) * 16)))
    const cambios = encontrarCeros(evalDerivRaw, min, max, muestras, rupturas)
      .map((x) => ajustarValorSimple(x, 1e-5, true))
      .filter((x) => {
        const h = 1e-5
        const izq = evalDerivRaw(x - h)
        const der = evalDerivRaw(x + h)
        return (
          Number.isFinite(izq) &&
          Number.isFinite(der) &&
          izq * der < 0 &&
          Math.abs(izq) > 1e-9 &&
          Math.abs(der) > 1e-9
        )
      })
    const cortes = [min, ...cambios, ...rupturas, max]
      .sort((a, b) => a - b)
      .filter((x, i, xs) => i === 0 || Math.abs(x - xs[i - 1]) > 1e-4)
    const intervalos = []
    for (let i = 0; i < cortes.length - 1; i++) {
      const a = cortes[i]
      const b = cortes[i + 1]
      const signo = evaluarSignoEnSubintervalo(evalDerivRaw, a, b, min, max)
      if (!Number.isFinite(signo) || Math.abs(signo) <= 1e-12) continue
      const grupo = signo > 0 ? 1 : -1
      const anterior = intervalos[intervalos.length - 1]
      if (
        anterior &&
        anterior.grupo === grupo &&
        Math.abs(anterior.intervalo[1] - a) < 1e-4 &&
        !rupturas.some((x) => Math.abs(x - a) < 1e-3)
      ) {
        anterior.intervalo[1] = b
      } else {
        intervalos.push({ grupo, intervalo: [a, b] })
      }
    }
    return {
      positivos: intervalos.filter((x) => x.grupo > 0).map((x) => x.intervalo),
      negativos: intervalos.filter((x) => x.grupo < 0).map((x) => x.intervalo),
    }
  }

  const inicioPeriodoMonotonia = useMemo(() => {
    if (!periodoFuncion) return 0
    const candidatos = [
      ...extremos.criticos,
      ...asintotas.verticales,
      ...cortesTramosActivos,
    ].filter((x) => x >= 0 && x < periodoFuncion)
    return candidatos.length > 0 ? Math.min(...candidatos) : 0
  }, [
    periodoFuncion,
    extremos.criticos,
    asintotas.verticales,
    cortesTramosActivos,
  ])

  const inicioPeriodoConcavidad = useMemo(() => {
    if (!periodoFuncion) return 0
    const candidatos = [
      ...extremos.inflexiones.map(([x]) => x),
      ...asintotas.verticales,
      ...cortesTramosActivos,
    ].filter((x) => x >= 0 && x < periodoFuncion)
    return candidatos.length > 0 ? Math.min(...candidatos) : 0
  }, [
    periodoFuncion,
    extremos.inflexiones,
    asintotas.verticales,
    cortesTramosActivos,
  ])

  const monotoniaPeriodo = useMemo(() => {
    if (!periodoFuncion || !activas.monotonia) {
      return { creciente: [], decreciente: [] }
    }
    const intervalos = calcularIntervalosVisibles(
      evalD1Raw,
      inicioPeriodoMonotonia,
      inicioPeriodoMonotonia + periodoFuncion,
      [...asintotas.verticales, ...cortesTramosActivos]
    )
    return {
      creciente: intervalos.positivos,
      decreciente: intervalos.negativos,
    }
  }, [
    periodoFuncion,
    inicioPeriodoMonotonia,
    activas.monotonia,
    asintotas.verticales,
    cortesTramosActivos,
    analisisExpr,
    modoTramos,
    tramosConfig,
    analisisTramos,
  ])

  const concavidadPeriodo = useMemo(() => {
    if (!periodoFuncion || !activas.concavidad) {
      return { haciaArriba: [], haciaAbajo: [] }
    }
    const intervalos = calcularIntervalosVisibles(
      evalD2Raw,
      inicioPeriodoConcavidad,
      inicioPeriodoConcavidad + periodoFuncion,
      [...asintotas.verticales, ...cortesTramosActivos]
    )
    return {
      haciaArriba: intervalos.positivos,
      haciaAbajo: intervalos.negativos,
    }
  }, [
    periodoFuncion,
    inicioPeriodoConcavidad,
    activas.concavidad,
    asintotas.verticales,
    cortesTramosActivos,
    analisisExpr,
    modoTramos,
    tramosConfig,
    analisisTramos,
  ])

  const replicarIntervalosEnVentana = (intervalos, min, max, periodo) => {
    const visibles = []
    for (const [a, b] of intervalos) {
      const kMin = Math.ceil((min - b) / periodo)
      const kMax = Math.floor((max - a) / periodo)
      for (let k = kMin; k <= kMax; k++) {
        const lo = Math.max(min, a + k * periodo)
        const hi = Math.min(max, b + k * periodo)
        if (hi - lo > 1e-6) visibles.push([lo, hi])
      }
    }
    return fusionarIntervalos(visibles)
  }

  const monotoniaGrafico = useMemo(() => {
    if (!activas.monotonia || (analisisExpr.error && !modoTramos)) {
      return { creciente: [], decreciente: [] }
    }
    if (periodoFuncion) {
      return {
        creciente: replicarIntervalosEnVentana(
          monotoniaPeriodo.creciente,
          liveXMin,
          liveXMax,
          periodoFuncion
        ),
        decreciente: replicarIntervalosEnVentana(
          monotoniaPeriodo.decreciente,
          liveXMin,
          liveXMax,
          periodoFuncion
        ),
      }
    }
    const intervalos = calcularIntervalosVisibles(
      evalD1Raw,
      liveXMin,
      liveXMax
    )
    return {
      creciente: intervalos.positivos,
      decreciente: intervalos.negativos,
    }
  }, [
    activas.monotonia,
    analisisExpr,
    modoTramos,
    periodoFuncion,
    monotoniaDatos,
    monotoniaPeriodo,
    liveXMin,
    liveXMax,
    verticalesGrafico,
    cortesTramosActivos,
  ])

  const concavidadGrafico = useMemo(() => {
    if (!activas.concavidad || (analisisExpr.error && !modoTramos)) {
      return { haciaArriba: [], haciaAbajo: [] }
    }
    if (periodoFuncion) {
      return {
        haciaArriba: replicarIntervalosEnVentana(
          concavidadPeriodo.haciaArriba,
          liveXMin,
          liveXMax,
          periodoFuncion
        ),
        haciaAbajo: replicarIntervalosEnVentana(
          concavidadPeriodo.haciaAbajo,
          liveXMin,
          liveXMax,
          periodoFuncion
        ),
      }
    }
    const intervalos = calcularIntervalosVisibles(
      evalD2Raw,
      liveXMin,
      liveXMax
    )
    return {
      haciaArriba: intervalos.positivos,
      haciaAbajo: intervalos.negativos,
    }
  }, [
    activas.concavidad,
    analisisExpr,
    modoTramos,
    periodoFuncion,
    concavidadDatos,
    concavidadPeriodo,
    liveXMin,
    liveXMax,
    verticalesGrafico,
    cortesTramosActivos,
  ])

  const riemannNAjustado = Math.max(1, Math.min(MAX_RIEMANN_N, Math.round(riemannN)))

  const datosIntegral = useMemo(() => {
    if (!activas.integrales || (analisisExpr.error && !modoTramos)) return null
    const ambosInfinitos = intAInf && intBInf
    const unLimiteInfinito = intAInf || intBInf
    const a = ambosInfinitos ? 0 : intAInf ? intB : intBInf ? intA : Math.min(intA, intB)
    const b = ambosInfinitos ? 0 : intAInf ? intB : intBInf ? intA : Math.max(intA, intB)
    const extremo = ambosInfinitos ? 0 : intAInf ? intB : intA
    const signo = !unLimiteInfinito && intA > intB ? -1 : 1
    const resultadoFinito = (valor) => ({ valor, divergente: false, infinito: null })
    const resultadoDivergente = (infinito = null) => ({
      valor: infinito ? infinito * Infinity : NaN,
      divergente: true,
      infinito,
    })

    if (!unLimiteInfinito && Math.abs(b - a) < 1e-9) {
      return {
        rectangsVisuales: [],
        sumaRiemann: 0,
        integralExacta: resultadoFinito(0),
        areaTotal: resultadoFinito(0),
        integralDiferencia: resultadoFinito(0),
        areaEntreCurvas: resultadoFinito(0),
        longitudArco: 0,
      }
    }

    const usarEntreCurvas = gActiva && !analisisG.error && riemannModo === 'entre'
    const hayG = gActiva && !analisisG.error
    const N = riemannNAjustado
    let visualA = intAInf ? liveXMin : intBInf ? intA : Math.min(intA, intB)
    let visualB = intBInf ? liveXMax : intAInf ? intB : Math.max(intA, intB)
    visualA = Math.max(visualA, liveXMin)
    visualB = Math.min(visualB, liveXMax)
    const dx = visualB > visualA ? (visualB - visualA) / N : 0
    let sumaRiemann = 0
    const rectangsVisuales = []

    if (dx > 0) {
      for (let i = 0; i < N; i++) {
        const xL = visualA + i * dx
        const xR = xL + dx
        const xMuestra =
          riemannTipo === 'izq' ? xL : riemannTipo === 'der' ? xR : (xL + xR) / 2
        const hf = evalFRaw(xMuestra)
        const hg = usarEntreCurvas ? evalGRaw(xMuestra) : 0
        if (
          Number.isFinite(hf) &&
          Math.abs(hf) < limiteVertical &&
          Number.isFinite(hg) &&
          Math.abs(hg) < limiteVertical
        ) {
          const diff = hf - hg
          sumaRiemann += diff * dx
          rectangsVisuales.push({ xL, xR, y0: hg, y1: hf, positivo: diff >= 0 })
        }
      }
    }

    const evalDiferenciaRaw = (x) => evalFRaw(x) - evalGRaw(x)
    const rangoRaicesMin = ambosInfinitos
      ? Math.min(analXMin, -100)
      : intAInf
        ? Math.min(analXMin, extremo - 100)
        : a
    const rangoRaicesMax = ambosInfinitos
      ? Math.max(analXMax, 100)
      : intBInf
        ? Math.max(analXMax, extremo + 100)
        : b
    const raicesF = encontrarCeros(
      evalFRaw,
      rangoRaicesMin,
      rangoRaicesMax,
      2400,
      asintotas.verticales
    )
    const raicesDiferencia = hayG
      ? encontrarCeros(
          evalDiferenciaRaw,
          rangoRaicesMin,
          rangoRaicesMax,
          2400,
          [...asintotas.verticales, ...asintotasG.verticales]
        )
      : []
    const cortesF = [
      ...raicesF,
      ...cortesTramosActivos,
    ]
    const cortesDiferencia = [
      ...raicesDiferencia,
      ...cortesTramosActivos,
    ]
    const estaEnIntervalo = (x) =>
      ambosInfinitos ||
      (intAInf ? x <= extremo : intBInf ? x >= extremo : x >= a && x <= b)
    const poloF = asintotas.verticales.some(estaEnIntervalo)
    const poloG = hayG && asintotasG.verticales.some(estaEnIntervalo)

    const integrarEnPiezas = (fn, inicio, fin, cortes) => {
      const puntos = [
        inicio,
        ...cortes
          .filter((x) => x > inicio + 1e-9 && x < fin - 1e-9)
          .sort((x, y) => x - y),
        fin,
      ]
      let total = 0
      for (let i = 0; i < puntos.length - 1; i++) {
        const parcial = simpsonCompuesto(fn, puntos[i], puntos[i + 1], 600)
        if (!Number.isFinite(parcial)) return NaN
        total += parcial
      }
      return total
    }

    const integrarImpropria = (fn, cortes) => {
      const integrarColas = (direccion) =>
        integrarColaImpropia(fn, extremo, direccion, cortes, ambosInfinitos)
      if (ambosInfinitos) {
        const izquierda = integrarColas(-1)
        const derecha = integrarColas(1)
        if (izquierda.divergente || derecha.divergente) {
          return resultadoDivergente(izquierda.infinito || derecha.infinito)
        }
        return resultadoFinito(izquierda.valor + derecha.valor)
      }
      const cola = integrarColas(intAInf ? -1 : 1)
      return cola.divergente
        ? resultadoDivergente(cola.infinito)
        : resultadoFinito(cola.valor)
    }

    const integrar = (fn, cortes, hayPolo) => {
      if (hayPolo) return resultadoDivergente()
      if (ambosInfinitos || unLimiteInfinito) return integrarImpropria(fn, cortes)
      const valor = integrarEnPiezas(fn, a, b, cortes)
      return Number.isFinite(valor) ? resultadoFinito(valor) : resultadoDivergente()
    }

    const integrarAreaFinita = (fn, cortes) => {
      if (poloF) return resultadoDivergente(1)
      if (unLimiteInfinito) return integrarImpropria((x) => Math.abs(fn(x)), cortes)
      const puntos = [
        a,
        ...cortes
          .filter((x) => x > a + 1e-9 && x < b - 1e-9)
          .sort((x, y) => x - y),
        b,
      ]
      let total = 0
      for (let i = 0; i < puntos.length - 1; i++) {
        const parcial = simpsonCompuesto(fn, puntos[i], puntos[i + 1], 600)
        if (!Number.isFinite(parcial)) return resultadoDivergente(1)
        total += Math.abs(parcial)
      }
      return resultadoFinito(total)
    }

    const integralBase = integrar(evalFRaw, cortesF, poloF)
    const areaTotal = integrarAreaFinita(evalFRaw, cortesF)
    const integralDiferencia = hayG
      ? integrar(evalDiferenciaRaw, cortesDiferencia, poloF || poloG)
      : resultadoFinito(0)
    const areaEntreCurvas = hayG
      ? poloF || poloG
        ? resultadoDivergente(1)
        : integrarAreaFinita(evalDiferenciaRaw, cortesDiferencia)
      : resultadoFinito(0)

    let longitudArco = NaN
    if (!unLimiteInfinito && !poloF) {
      const arco = (x) => {
        const d1 = evalD1Raw(x)
        if (Number.isFinite(d1) && Math.abs(d1) < 1e6) return Math.hypot(1, d1)
        const dAlt = evalD1Raw(x + 1e-5)
        return Number.isFinite(dAlt) && Math.abs(dAlt) < 1e6
          ? Math.hypot(1, dAlt)
          : NaN
      }
      longitudArco = integrarEnPiezas(arco, a, b, cortesTramosActivos)
    }

    return {
      rectangsVisuales,
      sumaRiemann: signo * sumaRiemann,
      integralExacta: integralBase.divergente
        ? resultadoDivergente(integralBase.infinito && signo * integralBase.infinito)
        : resultadoFinito(signo * integralBase.valor),
      areaTotal,
      integralDiferencia: integralDiferencia.divergente
        ? resultadoDivergente(integralDiferencia.infinito && signo * integralDiferencia.infinito)
        : resultadoFinito(signo * integralDiferencia.valor),
      areaEntreCurvas,
      longitudArco,
    }
  }, [
    activas.integrales,
    analisisExpr,
    modoTramos,
    tramosConfig,
    analisisTramos,
    gActiva,
    analisisG,
    riemannModo,
    intA,
    intB,
    intAInf,
    intBInf,
    riemannNAjustado,
    riemannTipo,
    limiteVertical,
    asintotas.verticales,
    asintotasG.verticales,
    cortesTramosActivos,
    analXMin,
    analXMax,
    liveXMin,
    liveXMax,
  ])

  const taylorDatos = useMemo(() => {
    if (!activas.taylor || (analisisExpr.error && !modoTramos)) return null
    const grado = Math.max(0, Math.min(MAX_TAYLOR_GRADO, Math.round(taylorGrado)))

    const piezaActivaTaylor = modoTramos
      ? analisisTramos[obtenerIndiceTramo(taylorC)]
      : analisisUnica
    const expresionTaylor = modoTramos
      ? tramosConfig.exprs[obtenerIndiceTramo(taylorC)]
      : expr

    // El círculo queda dentro del rango y separado de polos y cortes conocidos.
    const distMax = Math.max(
      0,
      Math.min(Math.abs(ejes.x.max - taylorC), Math.abs(taylorC - ejes.x.min))
    )
    const singularidadesReales = [
      ...asintotas.verticales,
      ...(modoTramos ? cortesTramosActivos : []),
    ]
      .map((x) => Math.abs(x - taylorC))
    const distSingularidad = singularidadesReales.length
      ? Math.min(...singularidadesReales)
      : Infinity
    const rMax = Math.min(20, distMax, distSingularidad * 0.9)
    let radioTaylor = 1
    let coefs = piezaActivaTaylor.error
      ? null
      : coeficientesTaylorSimbolicos(expresionTaylor, taylorC, grado)
    if (!coefs && !piezaActivaTaylor.error) {
      const resultadoCoeficientes = coeficientesTaylorComplejos(
        piezaActivaTaylor,
        taylorC,
        grado,
        rMax
      )
      radioTaylor = resultadoCoeficientes?.radio ?? 1
      coefs = resultadoCoeficientes?.coeficientes ?? null
    }

    let limitado = false
    if (!coefs) {
      // Función no analítica (|x|, etc.): derivadas numéricas, solo estables hasta grado ~8
      const gUso = Math.min(grado, 8)
      limitado = grado > gUso
      coefs = []
      const h = 0.04
      for (let k = 0; k <= gUso; k++) {
        let dk
        if (k === 0) dk = evalFRaw(taylorC)
        else if (k === 1) dk = evalD1Raw(taylorC)
        else if (k === 2) dk = evalD2Raw(taylorC)
        else {
          let suma = 0
          let valido = true
          for (let j = 0; j <= k; j++) {
            const comb = factorial(k) / (factorial(j) * factorial(k - j))
            const val = evalFRaw(taylorC + (k / 2 - j) * h)
            if (!Number.isFinite(val)) { valido = false; break }
            suma += (j % 2 === 0 ? 1 : -1) * comb * val
          }
          dk = valido ? suma / Math.pow(h, k) : NaN
        }
        coefs.push(Number.isFinite(dk) ? dk / factorial(k) : 0)
      }
    }
    coefs = coefs.map((coef, k) => {
      if (coef === 0) return 0
      const logAbs = Math.log(Math.abs(coef)) - k * Math.log(radioTaylor)
      return Number.isFinite(logAbs) && logAbs >= Math.log(1e-10) ? coef : 0
    })

    const evalTaylor = (x) => {
      const u = (x - taylorC) / radioTaylor
      let s = 0
      for (let k = coefs.length - 1; k >= 0; k--) s = s * u + coefs[k]
      if (!Number.isFinite(s) || Math.abs(s) > liveYSpan * 2.5) return NaN
      return s
    }

    const cFmt = formatearExacto(Math.abs(taylorC)).tex
    const cFormato = formatearExacto(taylorC)
    const base =
      Math.abs(taylorC) < 1e-7 ? 'x' : taylorC > 0 ? `(x - ${cFmt})` : `(x + ${cFmt})`

    const terminos = []
    let exactoPolinomio = cFormato.exacto
    coefs.forEach((bk, k) => {
      if (bk === 0) return
      const logAbs = Math.log(Math.abs(bk)) - k * Math.log(radioTaylor)
      if (!Number.isFinite(logAbs) || logAbs < Math.log(1e-10)) return
      const signo = bk < 0 ? '-' : terminos.length > 0 ? '+' : ''
      let absA
      if (logAbs > Math.log(Number.MAX_VALUE)) {
        const exponente = Math.floor(logAbs / Math.LN10)
        const mantisa = Math.exp(logAbs - exponente * Math.LN10)
        absA = `${formatearExacto(mantisa).tex}\\times 10^{${exponente}}`
        exactoPolinomio = false
      } else if (logAbs < Math.log(1e-11)) {
        const [mantisa, exponente] = Math.exp(logAbs).toExponential(6).split('e')
        absA = `${mantisa}\\times 10^{${Number(exponente)}}`
        exactoPolinomio = false
      } else {
        const formatoCoeficiente = formatearExacto(Math.exp(logAbs))
        absA = formatoCoeficiente.tex
        exactoPolinomio = exactoPolinomio && formatoCoeficiente.exacto
      }
      const coef = absA === '1' ? '' : absA
      if (k === 0) terminos.push(`${signo} ${absA}`)
      else if (k === 1) terminos.push(`${signo} ${coef}${base}`)
      else terminos.push(`${signo} ${coef}${base}^{${k}}`)
    })
    const texTerminos =
      terminos.length > 8 ? [...terminos.slice(0, 8), '+ \\cdots'] : terminos
    const dominioTaylor = calcularDominioContinuoFinito(
      evalTaylor,
      liveXMin,
      liveXMax,
      taylorC
    )

    return {
      grado,
      limitado,
      evalTaylor,
      dominio: dominioTaylor,
      exacto: exactoPolinomio,
      texPolinomio: texTerminos.length > 0 ? texTerminos.join(' ') : '0',
    }
  }, [activas.taylor, analisisExpr, analisisUnica, expr, modoTramos, tramosConfig, analisisTramos, taylorC, taylorGrado, liveYSpan, liveXMin, liveXMax, ejes.x, asintotas.verticales, cortesTramosActivos])

  const rangoSliderX = useMemo(() => {
    const maxAbs = Math.max(10, Math.abs(ejes.x.min), Math.abs(ejes.x.max))
    return calcularRangoCoherente(maxAbs)
  }, [ejes.x])

  const y0 = evalF(x0)
  const y0ValRaw = evalFRaw(x0)
  const mTangenteRaw = evalD1Raw(x0)

  const puntosMarcados = useMemo(() => {
    const lista = []
    if (activas.punto) {
      raicesGrafico.forEach(({ x, indice, replica }) => {
        lista.push({
          id: `root-${indice}`,
          key: `root-${indice}-${replica}`,
          x,
          y: 0,
          color: '#22c55e',
        })
      })
      if (Number.isFinite(y0)) {
        lista.push({ id: 'eval-x0', x: x0, y: y0, color: '#22c55e' })
      }
    }
    if (gActiva) {
      intersecciones.forEach(([xi, yi], i) => {
        lista.push({ id: `inter-${i}`, x: xi, y: yi, color: '#e879f9' })
      })
    }
    if (activas.derivadas && Number.isFinite(y0) && Number.isFinite(mTangenteRaw)) {
      if (!lista.some((p) => p.id === 'eval-x0')) {
        lista.push({ id: 'tan-x0', x: x0, y: y0, color: '#22c55e' })
      }
    }
    if (activas.limites) {
      const yIzq = evalF(limA - limDelta)
      const yDer = evalF(limA + limDelta)
      if (Number.isFinite(yIzq)) {
        lista.push({ id: 'lim-izq', x: limA - limDelta, y: yIzq, color: '#f97316' })
      }
      if (Number.isFinite(yDer)) {
        lista.push({ id: 'lim-der', x: limA + limDelta, y: yDer, color: '#a855f7' })
      }
    }
    if (activas.extremos || activas.monotonia) {
      extremos.maximos.forEach(([xm, ym], i) => {
        lista.push({ id: `max-${i}`, x: xm, y: ym, color: '#eab308' })
      })
      extremos.minimos.forEach(([xm, ym], i) => {
        lista.push({ id: `min-${i}`, x: xm, y: ym, color: '#38bdf8' })
      })
    }
    if (activas.extremos || activas.concavidad) {
      extremos.inflexiones.forEach(([xi, yi], i) => {
        lista.push({ id: `inf-${i}`, x: xi, y: yi, color: '#f43f5e' })
      })
    }
    if (activas.taylor) {
      const yc = evalF(taylorC)
      if (Number.isFinite(yc)) {
        lista.push({ id: 'taylor-c', x: taylorC, y: yc, color: '#ec4899' })
      }
    }
    return lista
  }, [
    activas,
    raicesGrafico,
    gActiva,
    intersecciones,
    x0,
    y0,
    mTangenteRaw,
    limA,
    limDelta,
    extremos,
    taylorC,
    analisisExpr,
    modoTramos,
    tramosConfig,
    analisisTramos,
  ])

  const puntoSeleccionado = useMemo(
    () => puntosMarcados.find((p) => p.id === puntoSeleccionadoId) ?? null,
    [puntosMarcados, puntoSeleccionadoId]
  )

  const manejarClicGrafico = ([px, py]) => {
    if (puntosMarcados.length === 0) {
      setPuntoSeleccionadoId(null)
      return
    }
    const [xMin, xMax] = boundsRef.current.x
    const [yMin, yMax] = boundsRef.current.y
    const spanX = Math.max(xMax - xMin, 1e-6)
    const spanY = Math.max(yMax - yMin, 1e-6)

    let masCercano = null
    let minDist = Infinity

    for (const p of puntosMarcados) {
      const dist = Math.hypot((p.x - px) / spanX, (p.y - py) / spanY)
      if (dist < minDist) {
        minDist = dist
        masCercano = p
      }
    }

    if (masCercano && minDist < 0.045) {
      setPuntoSeleccionadoId((prev) =>
        prev === masCercano.id ? null : masCercano.id
      )
    } else {
      setPuntoSeleccionadoId(null)
    }
  }

  const hayPanelesActivos = HERRAMIENTAS.some((h) => activas[h.id])

  const x0Fmt = formatearExacto(x0, { preferirDecimal: true })
  const expresionPunto = modoTramos
    ? tramosConfig.exprs[obtenerIndiceTramo(x0)]
    : expr
  const expresionOrigen = modoTramos
    ? tramosConfig.exprs[obtenerIndiceTramo(0)]
    : expr
  let expresionDerivadaPunto = ''
  try {
    expresionDerivadaPunto = derivative(
      parse(normalizarExpresion(expresionPunto)),
      'x'
    ).toString()
  } catch {
    // Se conserva el formato numérico si mathjs no puede derivar la expresión.
  }
  const limAFmt = formatearExacto(limA, { preferirDecimal: true })
  const intAFmt = intAInf
    ? { tex: '-\\infty' }
    : formatearExacto(intA, { preferirDecimal: true })
  const intBFmt = intBInf
    ? { tex: '+\\infty' }
    : formatearExacto(intB, { preferirDecimal: true })

  const formatearRectaTex = (subindice, mVal, bVal) => {
    const mLimpia = Math.abs(mVal) < 1e-10 ? 0 : mVal
    const bLimpia = Math.abs(bVal) < 1e-10 ? 0 : bVal

    if (mLimpia === 0) {
      const bFmt = formatearExacto(bLimpia)
      return `y_{\\text{${subindice}}} ${operadorIgualdad(bFmt)} ${bFmt.tex}`
    }

    const mFormato = formatearExacto(mLimpia)
    const mTex =
      Math.abs(mLimpia - 1) < 1e-10
        ? 'x'
        : Math.abs(mLimpia + 1) < 1e-10
          ? '-x'
          : `${mFormato.tex}x`

    if (bLimpia === 0) {
      return `y_{\\text{${subindice}}} ${operadorIgualdad(mFormato)} ${mTex}`
    }

    const signoB = bLimpia > 0 ? '+' : '-'
    const bFormato = formatearExacto(Math.abs(bLimpia))
    const absBTex = bFormato.tex
    return `y_{\\text{${subindice}}} ${operadorIgualdad(mFormato, bFormato)} ${mTex} ${signoB} ${absBTex}`
  }

  const ecuacionTangenteTex = useMemo(() => {
    if (!Number.isFinite(y0ValRaw) || !Number.isFinite(mTangenteRaw)) return ''
    const bVal = y0ValRaw - mTangenteRaw * x0
    return formatearRectaTex('tan', mTangenteRaw, bVal)
  }, [y0ValRaw, mTangenteRaw, x0])

  const ecuacionNormalTex = useMemo(() => {
    if (!Number.isFinite(y0ValRaw) || !Number.isFinite(mTangenteRaw)) return ''
    if (Math.abs(mTangenteRaw) < 1e-7) {
      return `x_{\\text{norm}} ${operadorIgualdad(x0Fmt)} ${x0Fmt.tex}`
    }
    const mNorm = -1 / mTangenteRaw
    const bNorm = y0ValRaw - mNorm * x0
    return formatearRectaTex('norm', mNorm, bNorm)
  }, [y0ValRaw, mTangenteRaw, x0, x0Fmt.tex])

  const renderTramosColoreados = (intervalos, color, prefix) => {
    const epsAsintota = Math.max((liveXMax - liveXMin) * 1e-4, 1e-4)
    const rupturasTodas = [...verticalesGrafico, ...cortesTramosActivos]
    const visIni = liveXMin
    const visFin = liveXMax
    const subTramos = []

    for (const [origA, origB] of intervalos) {
      if (origB < visIni || origA > visFin) continue
      const extA = Math.max(origA, visIni)
      const extB = Math.min(origB, visFin)

      const rupturasInternas = rupturasTodas
        .filter((v) => v > extA + 1e-5 && v < extB - 1e-5)
        .sort((p, q) => p - q)
      const cortes = [extA, ...rupturasInternas, extB]

      for (let k = 0; k < cortes.length - 1; k++) {
        let a = cortes[k]
        let b = cortes[k + 1]
        if (rupturasTodas.some((v) => Math.abs(v - a) < 1e-3)) a += epsAsintota
        if (rupturasTodas.some((v) => Math.abs(v - b) < 1e-3)) b -= epsAsintota
        if (b > a) subTramos.push([a, b])
      }
    }

    return subTramos.map(([a, b], i) => (
      <Plot.OfX
        key={`${prefix}-${i}`}
        domain={[a, b]}
        y={(x) => (x >= a && x <= b ? evalFGrafico(x) : NaN)}
        color={color}
        weight={4.4}
      />
    ))
  }

  return (
    <section>
      <style>{`
        @keyframes parpadeoCursor {
          0%, 49% { opacity: 1; }
          50%, 100% { opacity: 0; }
        }
        .calc-cursor {
          display: inline-block;
          width: 2px;
          height: 1.15em;
          background-color: #38bdf8;
          margin: 0 1px;
          vertical-align: middle;
          animation: parpadeoCursor 1s infinite;
        }
        .mafs-punto-etiqueta {
          paint-order: stroke fill;
          stroke: rgba(15, 23, 42, 0.92);
          stroke-width: 4px;
          stroke-linejoin: round;
          font-weight: 600;
        }
      `}</style>

      <h2 style={{ textAlign: 'center', marginBottom: '12px' }}>
        Cálculo de una variable
      </h2>

      {/* Ejemplos rápidos */}
      <div className="presets" style={{ justifyContent: 'center' }}>
        {EJEMPLOS_FUNCIONES.map((ej) => (
          <button
            key={ej.nombre}
            type="button"
            onClick={() => {
              if (ej.piecewise) {
                setModoTramos(true)
                setTramosConfig(ej.piecewise)
              } else {
                setModoTramos(false)
                setExpr(ej.expr)
              }
              setVersionExpr((v) => v + 1)
              setPuntoSeleccionadoId(null)
            }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <span>{ej.nombre}:</span>
            <Formula tex={ej.tex} />
          </button>
        ))}
      </div>

      {/* Calculadora física */}
      <CalculadoraFuncion
        modoTramos={modoTramos}
        onToggleModoTramos={setModoTramos}
        expr={expr}
        onChangeExpr={(nueva) => {
          setExpr(nueva)
          setPuntoSeleccionadoId(null)
        }}
        tramosConfig={tramosConfig}
        onChangeTramosConfig={(cfg) => {
          setTramosConfig(cfg)
          setPuntoSeleccionadoId(null)
        }}
        gActiva={gActiva}
        onToggleGActiva={(on) => {
          setGActiva(on)
          if (!on) setRiemannModo('eje')
          setPuntoSeleccionadoId(null)
        }}
        exprG={exprG}
        onChangeExprG={(nueva) => {
          setExprG(nueva)
          setPuntoSeleccionadoId(null)
        }}
        estadoCompilacion={estadoCompilacion}
        version={versionExpr}
      />

      {/* Botones tipo píldora para herramientas */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: '8px',
          margin: '14px 0 20px',
        }}
      >
        {HERRAMIENTAS.map((h) => {
          const on = Boolean(activas[h.id])
          return (
            <button
              key={h.id}
              type="button"
              onClick={() => toggleHerramienta(h.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                borderRadius: '999px',
                padding: '7px 14px',
                borderColor: on ? h.color : undefined,
                background: on ? `${h.color}22` : undefined,
                boxShadow: on ? `0 0 0 1px ${h.color}` : undefined,
                fontWeight: on ? '600' : undefined,
              }}
            >
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  backgroundColor: h.color,
                  opacity: on ? 1 : 0.55,
                }}
              />
              {h.nombre}
            </button>
          )
        })}
      </div>

      {/* Distribución lado a lado: Gráfico fijo a la izquierda, Paneles a la derecha */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-start',
          gap: '20px',
        }}
      >
        {/* Columna izquierda: Gráfico */}
        <div
          style={{
            flex: '1 1 460px',
            minWidth: 0,
            position: 'sticky',
            top: '14px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px' }}>
            <button
              type="button"
              onClick={() => {
                const vistaCentrada = {
                  x: { min: -10, max: 10 },
                  y: { min: -10, max: 10 },
                }
                setEjes(vistaCentrada)
                boundsRef.current = { x: [-10, 10], y: [-10, 10] }
                setLiveViewport([-10, 10, -10, 10])
                setVistaKey((k) => k + 1)
              }}
            >
              Centrar vista
            </button>
          </div>

          <GraficoErrorBoundary resetKey={`${expr}-${modoTramos}-${exprG}`}>
            <Mafs
              key={vistaKey}
              height={470}
              viewBox={{
                x: [ejes.x.min, ejes.x.max],
                y: [ejes.y.min, ejes.y.max],
              }}
              zoom={{ min: 0.002, max: 50 }}
              preserveAspectRatio="contain"
              onClick={manejarClicGrafico}
            >
              <EjesYViewport
                fallbackBounds={{
                  x: [ejes.x.min, ejes.x.max],
                  y: [ejes.y.min, ejes.y.max],
                }}
                boundsRef={boundsRef}
                onViewportChange={setLiveViewport}
              />

              {/* Rectángulos de Riemann (respecto al eje X o entre f y g) */}
              {activas.integrales &&
                datosIntegral?.rectangsVisuales.map((r, i) => (
                  <Polygon
                    key={`riem-${i}`}
                    points={[
                      [r.xL, r.y0],
                      [r.xR, r.y0],
                      [r.xR, r.y1],
                      [r.xL, r.y1],
                    ]}
                    color={r.positivo ? '#10b981' : '#ef4444'}
                    fillOpacity={0.34}
                    weight={datosIntegral.rectangsVisuales.length > 100 ? 0.35 : 1.2}
                  />
                ))}

              {/* Visualización de Dominio (eje X) e Imagen (eje Y) */}
              {activas.dominioImagen && dominioImagenDatos && (
                <>
                  {dominioImagenDatos.intervalosDominio.map((seg, i) => {
                    const x1 = seg.infIzq ? Math.min(seg.a, liveXMin * 1.5) : seg.a
                    const x2 = seg.infDer ? Math.max(seg.b, liveXMax * 1.5) : seg.b
                    return (
                      <Line.Segment
                        key={`dom-seg-${i}`}
                        point1={[x1, 0]}
                        point2={[x2, 0]}
                        color="#06b6d4"
                        weight={6}
                        opacity={0.85}
                      />
                    )
                  })}
                  {dominioImagenDatos.excluidosX.map((xv, i) => (
                    <g key={`dom-exc-${i}`}>
                      <Line.ThroughPoints
                        point1={[xv, 0]}
                        point2={[xv, 1]}
                        color="#06b6d4"
                        style="dashed"
                        opacity={0.35}
                        weight={1.2}
                      />
                      <Point x={xv} y={0} color="#06b6d4" />
                      <Point x={xv} y={0} color="#0f172a" />
                    </g>
                  ))}

                  {dominioImagenDatos.intervalosImagen.map((seg, i) => {
                    const y1 = Number.isFinite(seg.lo) ? seg.lo : liveYMin * 1.5
                    const y2 = Number.isFinite(seg.hi) ? seg.hi : liveYMax * 1.5
                    return (
                      <g key={`img-seg-${i}`}>
                        <Line.Segment
                          point1={[0, y1]}
                          point2={[0, y2]}
                          color="#f59e0b"
                          weight={6}
                          opacity={0.85}
                        />
                        {Number.isFinite(seg.lo) && (
                          <>
                            <Line.ThroughPoints
                              point1={[0, seg.lo]}
                              point2={[1, seg.lo]}
                              color="#f59e0b"
                              style="dashed"
                              opacity={0.35}
                              weight={1.2}
                            />
                            <Point x={0} y={seg.lo} color="#f59e0b" />
                            {seg.abiertoLo && (
                              <Point x={0} y={seg.lo} color="#0f172a" />
                            )}
                          </>
                        )}
                        {Number.isFinite(seg.hi) && (
                          <>
                            <Line.ThroughPoints
                              point1={[0, seg.hi]}
                              point2={[1, seg.hi]}
                              color="#f59e0b"
                              style="dashed"
                              opacity={0.35}
                              weight={1.2}
                            />
                            <Point x={0} y={seg.hi} color="#f59e0b" />
                            {seg.abiertoHi && (
                              <Point x={0} y={seg.hi} color="#0f172a" />
                            )}
                          </>
                        )}
                      </g>
                    )
                  })}
                </>
              )}

              {/* Asíntotas punteadas */}
              {activas.asintotas && verAsintotasGrafico && (
                <>
                  {asintotas.verticales.map((xv, i) => (
                    <Line.ThroughPoints
                      key={`av-${i}`}
                      point1={[xv, 0]}
                      point2={[xv, 1]}
                      color="#fb7185"
                      style="dashed"
                      weight={2}
                    />
                  ))}
                  {asintotas.horizontales.map((ah, i) => (
                    <Line.ThroughPoints
                      key={`ah-${i}`}
                      point1={[0, ah.y]}
                      point2={[1, ah.y]}
                      color="#fb7185"
                      style="dashed"
                      weight={2}
                    />
                  ))}
                  {asintotas.oblicuas.map((ao, i) => (
                    <Line.ThroughPoints
                      key={`ao-${i}`}
                      point1={[0, ao.b]}
                      point2={[1, ao.m + ao.b]}
                      color="#f59e0b"
                      style="dashed"
                      weight={2}
                    />
                  ))}
                </>
              )}

              {/* Curvas opcionales de f'(x) y f''(x) */}
              {activas.derivadas && verF1 && (!analisisExpr.error || modoTramos) && (
                <Plot.OfX y={evalD1Grafico} color="#f97316" weight={1.8} opacity={0.85} />
              )}
              {activas.derivadas && verF2 && (!analisisExpr.error || modoTramos) && (
                <Plot.OfX y={evalD2Grafico} color="#a855f7" weight={1.6} opacity={0.8} />
              )}

              {/* Polinomio de Taylor */}
              {activas.taylor && taylorDatos && (
                taylorDatos.dominio && (
                  <Plot.OfX
                    domain={taylorDatos.dominio}
                    y={taylorDatos.evalTaylor}
                    color="#ec4899"
                    weight={2.2}
                    style="dashed"
                  />
                )
              )}

              {/* Segunda función y = g(x) */}
              {gActiva &&
                !analisisG.error &&
                ramasContinuasG.map(([a, b], idx) => (
                  <Plot.OfX
                    key={`rama-g-${idx}`}
                    domain={[a, b]}
                    y={(x) => (x >= a && x <= b ? evalGGrafico(x) : NaN)}
                    color="#fbbf24"
                    weight={2.4}
                  />
                ))}

              {/* Función principal y = f(x) */}
              {(!analisisExpr.error || modoTramos) &&
                ramasContinuas.map(([a, b], idx) => (
                  <Plot.OfX
                    key={`rama-${idx}`}
                    domain={[a, b]}
                    y={(x) => (x >= a && x <= b ? evalFGrafico(x) : NaN)}
                    color="#38bdf8"
                    weight={2.8}
                  />
                ))}

              {/* Puntos abiertos/cerrados en saltos de funciones a trozos */}
              {saltosTramos.map((s, idx) => (
                <g key={`salto-${idx}`}>
                  <Point x={s.x} y={s.yCerrado} color="#38bdf8" />
                  <Point x={s.x} y={s.yAbierto} color="#38bdf8" />
                  <Point x={s.x} y={s.yAbierto} color="#0f172a" />
                </g>
              ))}

              {/* Crecimiento / Decrecimiento */}
              {activas.monotonia && (!analisisExpr.error || modoTramos) && (
                <>
                  {renderTramosColoreados(monotoniaGrafico.creciente, '#22c55e', 'crec')}
                  {renderTramosColoreados(monotoniaGrafico.decreciente, '#f97316', 'decr')}
                </>
              )}

              {/* Concavidad y Convexidad */}
              {activas.concavidad && (!analisisExpr.error || modoTramos) && (
                <>
                  {renderTramosColoreados(concavidadGrafico.haciaArriba, '#a855f7', 'conc-up')}
                  {renderTramosColoreados(concavidadGrafico.haciaAbajo, '#f43f5e', 'conc-dn')}
                </>
              )}

              {/* Recta tangente y recta normal */}
              {activas.derivadas &&
                Number.isFinite(y0) &&
                Number.isFinite(mTangenteRaw) && (() => {
                  const normT = Math.hypot(1, mTangenteRaw)
                  const esHorizontal = Math.abs(mTangenteRaw) < 1e-7
                  const mNorm = esHorizontal ? 0 : -1 / mTangenteRaw
                  const normN = esHorizontal ? 1 : Math.hypot(1, mNorm)

                  return (
                    <>
                      <Line.ThroughPoints
                        point1={[x0, y0]}
                        point2={[x0 + 1 / normT, y0 + mTangenteRaw / normT]}
                        color="#22c55e"
                        weight={2.2}
                      />
                      {verNormal && (
                        <Line.ThroughPoints
                          point1={[x0, y0]}
                          point2={
                            esHorizontal
                              ? [x0, y0 + 1]
                              : [x0 + 1 / normN, y0 + mNorm / normN]
                          }
                          color="#06b6d4"
                          style="dashed"
                          weight={2}
                        />
                      )}
                    </>
                  )
                })()}

              {/* Guías punteadas de (x0, f(x0)) */}
              {activas.punto && Number.isFinite(y0) && (
                <>
                  <Line.Segment
                    point1={[x0, 0]}
                    point2={[x0, y0]}
                    color="#22c55e"
                    style="dashed"
                    opacity={0.65}
                  />
                  <Line.Segment
                    point1={[0, y0]}
                    point2={[x0, y0]}
                    color="#22c55e"
                    style="dashed"
                    opacity={0.65}
                  />
                </>
              )}

              {/* Línea vertical de límite en x = limA */}
              {activas.limites && (
                <Line.ThroughPoints
                  point1={[limA, 0]}
                  point2={[limA, 1]}
                  color="#f97316"
                  style="dashed"
                  opacity={0.6}
                />
              )}

              {/* Puntos marcados presionables */}
              {puntosMarcados.map((p) => (
                <Point key={p.key ?? p.id} x={p.x} y={p.y} color={p.color} />
              ))}

              {/* Etiqueta exacta flotante */}
              {puntoSeleccionado && (() => {
                const pxFmt = formatearExacto(puntoSeleccionado.x)
                const pyFmt = formatearExacto(puntoSeleccionado.y)
                const cercaArriba =
                  puntoSeleccionado.y > liveYMin + (liveYMax - liveYMin) * 0.82
                return (
                  <Text
                    x={puntoSeleccionado.x}
                    y={puntoSeleccionado.y}
                    attach={cercaArriba ? 'se' : 'ne'}
                    attachDistance={14}
                    size={14}
                    color={puntoSeleccionado.color}
                    svgTextProps={{ className: 'mafs-punto-etiqueta' }}
                  >
                    ({pxFmt.texto}, {pyFmt.texto})
                  </Text>
                )
              })()}
            </Mafs>
          </GraficoErrorBoundary>

          <p style={{ fontSize: '12.5px', opacity: 0.75, marginTop: '8px' }}>
            Haz clic sobre cualquier punto marcado en el gráfico para ver sus
            coordenadas exactas. Usa la rueda para zoom y arrastra para moverte.
          </p>
        </div>

        {/* Columna derecha: Paneles seleccionados */}
        <div
          style={{
            flex: '1 1 340px',
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          {!hayPanelesActivos && (
            <div
              style={{
                padding: '24px',
                borderRadius: '14px',
                border: '1px dashed rgba(148, 163, 184, 0.45)',
                textAlign: 'center',
                opacity: 0.8,
              }}
            >
              Activa cualquiera de los botones superiores para explorar sus
              controles y resultados aquí a la par del gráfico.
            </div>
          )}

          {/* 1. Punto, Raíces e Intersecciones */}
          {activas.punto && (
            <div style={estiloTarjetaPanel('#22c55e')}>
              <h3 style={{ marginTop: 0, color: '#22c55e' }}>
                Evaluación puntual, raíces{gActiva ? ' e intersecciones' : ''}
              </h3>
              <SliderParametro
                simboloTex="x_0"
                descripcion="punto a evaluar"
                value={x0}
                min={ejes.x.min}
                max={ejes.x.max}
                step={rangoSliderX.step}
                onChange={setX0}
                color="#22c55e"
              />
              <Formula
                block
                tex={formatearEvaluacionTex(
                  'f',
                  expresionPunto,
                  x0Fmt,
                  y0ValRaw
                )}
              />
              {gActiva && Number.isFinite(evalGRaw(x0)) && (
                <Formula
                  block
                  tex={formatearEvaluacionTex(
                    'g',
                    exprG,
                    x0Fmt,
                    evalGRaw(x0)
                  )}
                />
              )}
              <div style={{ fontSize: '14px', marginTop: '6px' }}>
                <strong>Ordenada al origen:</strong>{' '}
                {Number.isFinite(evalFRaw(0)) ? (
                  <>
                    <Formula
                      tex={`\\left(0,\\, ${formatearExacto(evalFRaw(0)).tex}\\right)`}
                    />
                    <Formula
                      tex={formatearEvaluacionTex(
                        'f',
                        expresionOrigen,
                        formatearExacto(0),
                        evalFRaw(0)
                      )}
                    />
                  </>
                ) : (
                  <Formula tex="\nexists" />
                )}
              </div>
              <div style={{ fontSize: '14px', marginTop: '8px' }}>
                <strong>Raíces de <Formula tex="f(x)" /> (clic para resaltar):</strong>{' '}
                {raices.length > 0 ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      flexWrap: 'wrap',
                      gap: '6px',
                      marginTop: '6px',
                    }}
                  >
                    {raices.map((r, i) => {
                      const rFmt = formatearExacto(r)
                      const id = `root-${i}`
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() =>
                            setPuntoSeleccionadoId((prev) => (prev === id ? null : id))
                          }
                          style={{
                            padding: '3px 9px',
                            fontSize: '13px',
                            borderColor:
                              puntoSeleccionadoId === id ? '#22c55e' : undefined,
                          }}
                        >
                          <Formula
                            tex={
                              periodoFuncion
                                ? `x ${operadorIgualdad(rFmt, formatearExacto(periodoFuncion))} ${rFmt.tex} + ${formatearPeriodoKTex(periodoFuncion)},\\; k \\in \\mathbb{Z}`
                                : `x ${operadorIgualdad(rFmt)} ${rFmt.tex}`
                            }
                          />
                        </button>
                      )
                    })}
                  </span>
                ) : (
                  'Ninguna en el dominio analizado'
                )}
              </div>

              {gActiva && (
                <div style={{ fontSize: '14px', marginTop: '10px' }}>
                  <strong style={{ color: '#e879f9' }}>
                    Intersecciones <Formula tex="f(x) = g(x)" />:
                  </strong>{' '}
                  {intersecciones.length > 0 ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        flexWrap: 'wrap',
                        gap: '6px',
                        marginTop: '6px',
                      }}
                    >
                      {intersecciones.map(([xi, yi], i) => {
                        const id = `inter-${i}`
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() =>
                              setPuntoSeleccionadoId((prev) =>
                                prev === id ? null : id
                              )
                            }
                            style={{
                              padding: '3px 9px',
                              fontSize: '13px',
                              borderColor:
                                puntoSeleccionadoId === id ? '#e879f9' : undefined,
                            }}
                          >
                            <Formula
                              tex={`\\left(${formatearExacto(xi).tex},\\, ${formatearExacto(yi).tex}\\right)`}
                            />
                          </button>
                        )
                      })}
                    </span>
                  ) : (
                    'Ninguna en el dominio analizado'
                  )}
                </div>
              )}
            </div>
          )}

          {/* 2. Dominio, Imagen, Paridad y Periodicidad */}
          {activas.dominioImagen && dominioImagenDatos && (
            <div style={estiloTarjetaPanel('#06b6d4')}>
              <h3 style={{ marginTop: 0, color: '#06b6d4' }}>
                Dominio, Imagen y Simetría
              </h3>

              <div style={{ fontSize: '14px', marginBottom: '10px' }}>
                <strong style={{ color: '#06b6d4' }}>
                  ● Dominio (proyección en eje <Formula tex="X" />):
                </strong>
                <div style={{ marginTop: '4px', overflowX: 'auto', maxWidth: '100%' }}>
                  {dominioImagenDatos.intervalosDominio.length > 0 ? (
                    <Formula
                      block
                      tex={`\\operatorname{Dom}(f) ${operadorDominioImagen(dominioImagenDatos.intervalosDominio)} ${dominioImagenDatos.intervalosDominio
                        .map((s) => {
                          const izq = s.infIzq ? '-\\infty' : formatearExacto(s.a).tex
                          const der = s.infDer ? '+\\infty' : formatearExacto(s.b).tex
                          const pI = s.infIzq || s.abiertoIzq ? '(' : '['
                          const pD = s.infDer || s.abiertoDer ? ')' : ']'
                          return `\\left${pI}${izq},\\, ${der}\\right${pD}`
                        })
                        .join(' \\cup ')}`}
                    />
                  ) : (
                    <Formula block tex="\operatorname{Dom}(f) = \emptyset" />
                  )}
                </div>
              </div>

              <div style={{ fontSize: '14px', marginBottom: '10px' }}>
                <strong style={{ color: '#f59e0b' }}>
                  ● Imagen / Recorrido (proyección en eje <Formula tex="Y" />):
                </strong>
                <div style={{ marginTop: '4px', overflowX: 'auto', maxWidth: '100%' }}>
                  {dominioImagenDatos.intervalosImagen.length > 0 ? (
                    <Formula
                      block
                      tex={`\\operatorname{Im}(f) ${operadorDominioImagen(dominioImagenDatos.intervalosImagen, true)} ${dominioImagenDatos.intervalosImagen
                        .map((s) => {
                          const izq = !Number.isFinite(s.lo)
                            ? '-\\infty'
                            : formatearExacto(s.lo).tex
                          const der = !Number.isFinite(s.hi)
                            ? '+\\infty'
                            : formatearExacto(s.hi).tex
                          const pI = !Number.isFinite(s.lo) || s.abiertoLo ? '(' : '['
                          const pD = !Number.isFinite(s.hi) || s.abiertoHi ? ')' : ']'
                          return `\\left${pI}${izq},\\, ${der}\\right${pD}`
                        })
                        .join(' \\cup ')}`}
                    />
                  ) : (
                    <Formula block tex="\operatorname{Im}(f) = \emptyset" />
                  )}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1px solid rgba(6, 182, 212, 0.35)',
                  background: 'rgba(6, 182, 212, 0.06)',
                  fontSize: '13.5px',
                  marginBottom: '10px',
                }}
              >
                <div>
                  <strong>Paridad:</strong>{' '}
                  {dominioImagenDatos.simetria.paridad === 'par' && (
                    <span>
                      <strong>Función Par</strong> (<Formula tex="f(-x) = f(x)" />, simétrica respecto al eje <Formula tex="Y" />)
                    </span>
                  )}
                  {dominioImagenDatos.simetria.paridad === 'impar' && (
                    <span>
                      <strong>Función Impar</strong> (<Formula tex="f(-x) = -f(x)" />, simétrica respecto al origen)
                    </span>
                  )}
                  {dominioImagenDatos.simetria.paridad === 'nula' && (
                    <span>
                      <strong>Par e Impar</strong> (<Formula tex="f(x) = 0" />)
                    </span>
                  )}
                  {dominioImagenDatos.simetria.paridad === 'ninguna' && (
                    <span>Sin paridad (<Formula tex="f(-x) \neq \pm f(x)" />)</span>
                  )}
                </div>

                <div>
                  <strong>Periodicidad:</strong>{' '}
                  {dominioImagenDatos.simetria.periodo ? (
                    <span>
                      <strong>Periódica</strong> con período fundamental{' '}
                      <Formula tex={formatearExacto(dominioImagenDatos.simetria.periodo).tex} />
                    </span>
                  ) : (
                    <span>No periódica</span>
                  )}
                </div>
              </div>

              <p style={{ fontSize: '12.5px', opacity: 0.8, marginBottom: 0 }}>
                En el plano, la barra <span style={{ color: '#06b6d4' }}>cian</span> sobre
                el eje X muestra el dominio y la barra{' '}
                <span style={{ color: '#f59e0b' }}>ámbar</span> sobre el eje Y muestra la
                imagen.
              </p>
            </div>
          )}

          {/* 3. Límites */}
          {activas.limites && infoLimite && (
            <div style={estiloTarjetaPanel('#f97316')}>
              <h3 style={{ marginTop: 0, color: '#f97316' }}>
                Límites y continuidad
              </h3>
              <SliderParametro
                simboloTex="a"
                descripcion="punto"
                value={limA}
                min={ejes.x.min}
                max={ejes.x.max}
                step={rangoSliderX.step}
                onChange={setLimA}
                color="#f97316"
              />
              <SliderParametro
                simboloTex="\delta"
                descripcion="aproximación"
                value={limDelta}
                min={0.01}
                max={2}
                step={0.01}
                onChange={setLimDelta}
                color="#a855f7"
              />
              <Formula
                block
                tex={`\\lim_{x \\to ${limAFmt.tex}^-} f(x) ${operadorResultadoLimite(infoLimite.limIzq)} ${formatearResultadoLimite(infoLimite.limIzq)} \\qquad \\lim_{x \\to ${limAFmt.tex}^+} f(x) ${operadorResultadoLimite(infoLimite.limDer)} ${formatearResultadoLimite(infoLimite.limDer)}`}
              />
              <Formula
                block
                tex={`\\lim_{x \\to ${limAFmt.tex}} f(x) ${operadorResultadoLimite(infoLimite.bilateral)} ${formatearResultadoLimite(infoLimite.bilateral)}`}
              />
              <div style={{ fontSize: '14px', marginTop: '6px' }}>
                <Formula
                  tex={
                    Number.isFinite(infoLimite.fa)
                      ? `f\\left(${limAFmt.tex}\\right) ${operadorIgualdad(limAFmt, formatearExacto(infoLimite.fa))} ${formatearExacto(infoLimite.fa).tex}`
                      : `f\\left(${limAFmt.tex}\\right) = \\text{Indefinido}`
                  }
                />
                {infoLimite.bilateral.tipo === 'finito' &&
                  (!Number.isFinite(infoLimite.fa) ||
                    Math.abs(infoLimite.fa - infoLimite.bilateral.valor) > 1e-2) && (
                    <span> → Discontinuidad evitable en este punto.</span>
                  )}
                {infoLimite.limIzq.tipo === 'finito' &&
                  infoLimite.limDer.tipo === 'finito' &&
                  Math.abs(infoLimite.limIzq.valor - infoLimite.limDer.valor) >= 1e-2 && (
                    <span> → Discontinuidad de salto finito.</span>
                  )}
              </div>
            </div>
          )}

          {/* 4. Asíntotas */}
          {activas.asintotas && (
            <div style={estiloTarjetaPanel('#fb7185')}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '8px',
                  marginBottom: '10px',
                }}
              >
                <h3 style={{ margin: 0, color: '#fb7185' }}>Asíntotas</h3>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '13px',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={verAsintotasGrafico}
                    onChange={(e) => setVerAsintotasGrafico(e.target.checked)}
                  />
                  <span>Mostrar líneas punteadas</span>
                </label>
              </div>

              <div style={{ fontSize: '14px', marginBottom: '6px' }}>
                <strong>Verticales:</strong>{' '}
                {asintotas.verticales.length > 0 ? (
                  <Formula
                    tex=                    {asintotas.verticales
                    .map((v) => {
                      const formato = formatearExacto(v)
                      return `x ${operadorIgualdad(formato)} ${formato.tex}`
                    })
                      .join(',\\; ')}
                  />
                ) : (
                  'No tiene'
                )}
              </div>
              <div style={{ fontSize: '14px', marginBottom: '6px' }}>
                <strong>Horizontales:</strong>{' '}
                {asintotas.horizontales.length > 0 ? (
                  <Formula
                    tex={asintotas.horizontales
                      .map((h) => {
                        const formato = formatearExacto(h.y)
                        return `y ${operadorIgualdad(formato)} ${formato.tex}\\; (x \\to ${h.lado})`
                      })
                      .join(',\\; ')}
                  />
                ) : (
                  'No tiene'
                )}
              </div>
              <div style={{ fontSize: '14px', marginBottom: 0 }}>
                <strong>Oblicuas:</strong>{' '}
                {asintotas.oblicuas.length > 0 ? (
                  <Formula
                    tex={asintotas.oblicuas
                      .map(
                        (o) =>
                          `y ${operadorIgualdad(formatearExacto(o.m), formatearExacto(o.b))} ${formatearExacto(o.m).tex}x ${o.b >= 0 ? '+' : '-'} ${formatearExacto(Math.abs(o.b)).tex}\\; (x \\to ${o.lado})`
                      )
                      .join(',\\; ')}
                  />
                ) : (
                  'No tiene'
                )}
              </div>
            </div>
          )}

          {/* 5. Derivadas, Recta Tangente y Recta Normal */}
          {activas.derivadas && (
            <div style={estiloTarjetaPanel('#38bdf8')}>
              <h3 style={{ marginTop: 0, color: '#38bdf8' }}>
                Derivadas, tangente y normal
              </h3>
              {!modoTramos && analisisExpr.texD1 && (
                <Formula block tex={`f'(x) = ${analisisExpr.texD1}`} />
              )}
              {!modoTramos && analisisExpr.texD2 && (
                <Formula block tex={`f''(x) = ${analisisExpr.texD2}`} />
              )}

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '14px',
                  margin: '10px 0 12px',
                  fontSize: '13.5px',
                }}
              >
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <input
                    type="checkbox"
                    checked={verNormal}
                    onChange={(e) => setVerNormal(e.target.checked)}
                  />
                  <span>Recta</span>
                  <span style={{ color: '#06b6d4' }}>normal</span>
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <input
                    type="checkbox"
                    checked={verF1}
                    onChange={(e) => setVerF1(e.target.checked)}
                  />
                  <span>Graficar</span>
                  <span style={{ color: '#f97316' }}>
                    <Formula tex="f'(x)" />
                  </span>
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <input
                    type="checkbox"
                    checked={verF2}
                    onChange={(e) => setVerF2(e.target.checked)}
                  />
                  <span>Graficar</span>
                  <span style={{ color: '#a855f7' }}>
                    <Formula tex="f''(x)" />
                  </span>
                </label>
              </div>

              <SliderParametro
                simboloTex="x_0"
                descripcion="punto de contacto"
                value={x0}
                min={ejes.x.min}
                max={ejes.x.max}
                step={rangoSliderX.step}
                onChange={setX0}
                color="#22c55e"
              />

              {Number.isFinite(y0ValRaw) && Number.isFinite(mTangenteRaw) ? (
                <>
                  <Formula
                    block
                    tex={formatearEvaluacionTex(
                      "f'",
                      expresionDerivadaPunto,
                      x0Fmt,
                      mTangenteRaw
                    )}
                  />
                  <div style={{ color: '#22c55e' }}>
                    <Formula block tex={ecuacionTangenteTex} />
                  </div>
                  <div style={{ color: '#06b6d4' }}>
                    <Formula block tex={ecuacionNormalTex} />
                  </div>
                  <div style={{ fontSize: '14px', marginTop: '6px' }}>
                    <strong>Pendiente en </strong>
                    <Formula tex={`x_0 ${operadorIgualdad(x0Fmt)} ${x0Fmt.tex}`} />:{' '}
                    {Math.abs(mTangenteRaw) < 1e-4 ? (
                      <span>
                        Punto estacionario (<Formula tex="f'(x_0) = 0" />, normal vertical)
                      </span>
                    ) : mTangenteRaw > 0 ? (
                      <span>
                        Positiva (<Formula tex="f'(x_0) > 0" />)
                      </span>
                    ) : (
                      <span>
                        Negativa (<Formula tex="f'(x_0) < 0" />)
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <p style={{ fontSize: '13.5px', opacity: 0.85, marginBottom: 0 }}>
                  La función no es derivable o no está definida en{' '}
                  <Formula tex={`x_0 ${operadorIgualdad(x0Fmt)} ${x0Fmt.tex}`} />.
                </p>
              )}
            </div>
          )}

          {/* 6. Crecimiento y Decrecimiento */}
          {activas.monotonia && (
            <div style={estiloTarjetaPanel('#14b8a6')}>
              <h3 style={{ marginTop: 0, color: '#14b8a6' }}>
                Crecimiento y decrecimiento
              </h3>
              <div style={{ fontSize: '14px', marginBottom: '10px' }}>
                <strong style={{ color: '#22c55e' }}>
                  ↗ Estrictamente creciente (<Formula tex="f'(x) > 0" />):
                </strong>
                <div style={{ marginTop: '4px', overflowX: 'auto', maxWidth: '100%' }}>
                  <Formula
                    block
                    tex={
                      periodoFuncion
                        ? intervalosPeriodicosTex(monotoniaPeriodo.creciente) ?? '\\emptyset'
                        : formatearIntervalosTex(
                            monotoniaDatos.creciente,
                            analXMin,
                            analXMax,
                            dominioImagenDatos?.intervalosDominio ?? []
                          )
                    }
                  />
                </div>
              </div>

              <div style={{ fontSize: '14px', marginBottom: 0 }}>
                <strong style={{ color: '#f97316' }}>
                  ↘ Estrictamente decreciente (<Formula tex="f'(x) < 0" />):
                </strong>
                <div style={{ marginTop: '4px', overflowX: 'auto', maxWidth: '100%' }}>
                  <Formula
                    block
                    tex={
                      periodoFuncion
                        ? intervalosPeriodicosTex(monotoniaPeriodo.decreciente) ?? '\\emptyset'
                        : formatearIntervalosTex(
                            monotoniaDatos.decreciente,
                            analXMin,
                            analXMax,
                            dominioImagenDatos?.intervalosDominio ?? []
                          )
                    }
                  />
                </div>
              </div>
            </div>
          )}

          {/* 7. Concavidad y Convexidad */}
          {activas.concavidad && (
            <div style={estiloTarjetaPanel('#a855f7')}>
              <h3 style={{ marginTop: 0, color: '#a855f7' }}>
                Concavidad y convexidad
              </h3>
              <div style={{ fontSize: '14px', marginBottom: '10px' }}>
                <strong style={{ color: '#a855f7' }}>
                  ⌣ Cóncava hacia arriba / Convexa (<Formula tex="f''(x) > 0" />):
                </strong>
                <div style={{ marginTop: '4px', overflowX: 'auto', maxWidth: '100%' }}>
                  <Formula
                    block
                    tex={
                      periodoFuncion
                        ? intervalosPeriodicosTex(concavidadPeriodo.haciaArriba) ?? '\\emptyset'
                        : formatearIntervalosTex(
                            concavidadDatos.haciaArriba,
                            analXMin,
                            analXMax,
                            dominioImagenDatos?.intervalosDominio ?? []
                          )
                    }
                  />
                </div>
              </div>

              <div style={{ fontSize: '14px', marginBottom: '10px' }}>
                <strong style={{ color: '#f43f5e' }}>
                  ⌢ Cóncava hacia abajo / Cóncava (<Formula tex="f''(x) < 0" />):
                </strong>
                <div style={{ marginTop: '4px', overflowX: 'auto', maxWidth: '100%' }}>
                  <Formula
                    block
                    tex={
                      periodoFuncion
                        ? intervalosPeriodicosTex(concavidadPeriodo.haciaAbajo) ?? '\\emptyset'
                        : formatearIntervalosTex(
                            concavidadDatos.haciaAbajo,
                            analXMin,
                            analXMax,
                            dominioImagenDatos?.intervalosDominio ?? []
                          )
                    }
                  />
                </div>
              </div>

              <div style={{ fontSize: '14px', marginBottom: 0 }}>
                <strong>Puntos de inflexión:</strong>{' '}
                {extremos.inflexiones.length > 0 ? (
                  <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
                    <Formula
                      tex={formatearPuntosPeriodicosTex(extremos.inflexiones)}
                    />
                  </div>
                ) : (
                  'No tiene'
                )}
              </div>
            </div>
          )}

          {/* 8. Extremos e Inflexión */}
          {activas.extremos && (
            <div style={estiloTarjetaPanel('#eab308')}>
              <h3 style={{ marginTop: 0, color: '#eab308' }}>
                Extremos locales y puntos de inflexión
              </h3>
              <div style={{ fontSize: '14px', marginBottom: '6px' }}>
                <strong style={{ color: '#eab308' }}>Máximos locales:</strong>{' '}
                {extremos.maximos.length > 0 ? (
                  <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
                    <Formula tex={formatearPuntosPeriodicosTex(extremos.maximos)} />
                  </div>
                ) : (
                  'No tiene'
                )}
              </div>
              <div style={{ fontSize: '14px', marginBottom: '6px' }}>
                <strong style={{ color: '#38bdf8' }}>Mínimos locales:</strong>{' '}
                {extremos.minimos.length > 0 ? (
                  <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
                    <Formula tex={formatearPuntosPeriodicosTex(extremos.minimos)} />
                  </div>
                ) : (
                  'No tiene'
                )}
              </div>
              <div style={{ fontSize: '14px', marginBottom: 0 }}>
                <strong style={{ color: '#f43f5e' }}>Puntos de inflexión:</strong>{' '}
                {extremos.inflexiones.length > 0 ? (
                  <div style={{ overflowX: 'auto', maxWidth: '100%' }}>
                    <Formula
                      tex={formatearPuntosPeriodicosTex(extremos.inflexiones)}
                    />
                  </div>
                ) : (
                  'No tiene'
                )}
              </div>
            </div>
          )}

          {/* 9. Integrales, Sumas de Riemann, Área entre curvas y Longitud de arco */}
          {activas.integrales && datosIntegral && (
            <div style={estiloTarjetaPanel('#10b981')}>
              <h3 style={{ marginTop: 0, color: '#10b981' }}>
                Integral definida, áreas y longitud de arco
              </h3>

              <SliderParametro
                simboloTex="a"
                descripcion="límite inferior"
                value={intA}
                min={ejes.x.min}
                max={ejes.x.max}
                step={rangoSliderX.step}
                onChange={setIntA}
                color="#10b981"
                disabled={intAInf}
              />
              <button
                type="button"
                aria-pressed={intAInf}
                onClick={() => setIntAInf((valor) => !valor)}
                style={{
                  marginTop: '-8px',
                  marginBottom: '14px',
                  borderColor: intAInf ? '#10b981' : undefined,
                  background: intAInf ? 'rgba(16, 185, 129, 0.16)' : undefined,
                  fontWeight: intAInf ? 'bold' : undefined,
                }}
              >
                a = -∞
              </button>
              <SliderParametro
                simboloTex="b"
                descripcion="límite superior"
                value={intB}
                min={ejes.x.min}
                max={ejes.x.max}
                step={rangoSliderX.step}
                onChange={setIntB}
                color="#10b981"
                disabled={intBInf}
              />
              <button
                type="button"
                aria-pressed={intBInf}
                onClick={() => setIntBInf((valor) => !valor)}
                style={{
                  marginTop: '-8px',
                  marginBottom: '14px',
                  borderColor: intBInf ? '#10b981' : undefined,
                  background: intBInf ? 'rgba(16, 185, 129, 0.16)' : undefined,
                  fontWeight: intBInf ? 'bold' : undefined,
                }}
              >
                b = +∞
              </button>
              <SliderParametro
                simboloTex="n"
                descripcion="rectángulos"
                value={riemannNAjustado}
                min={1}
                max={MAX_RIEMANN_N}
                step={1}
                onChange={(v) =>
                  setRiemannN(Math.max(1, Math.min(MAX_RIEMANN_N, Math.round(v))))
                }
                color="#38bdf8"
              />

              {gActiva && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '8px',
                    marginBottom: '10px',
                  }}
                >
                  {[
                    { id: 'eje', label: 'Rectángulos respecto al eje X' },
                    { id: 'entre', label: 'Rectángulos entre f(x) y g(x)' },
                  ].map((op) => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => setRiemannModo(op.id)}
                      style={{
                        borderColor: riemannModo === op.id ? '#fbbf24' : undefined,
                        background:
                          riemannModo === op.id ? 'rgba(251, 191, 36, 0.16)' : undefined,
                        fontWeight: riemannModo === op.id ? 'bold' : undefined,
                      }}
                    >
                      {op.label}
                    </button>
                  ))}
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '8px',
                  marginBottom: '12px',
                }}
              >
                {[
                  { id: 'izq', label: 'Suma izquierda' },
                  { id: 'medio', label: 'Punto medio' },
                  { id: 'der', label: 'Suma derecha' },
                ].map((op) => (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => setRiemannTipo(op.id)}
                    style={{
                      borderColor: riemannTipo === op.id ? '#10b981' : undefined,
                      background:
                        riemannTipo === op.id ? 'rgba(16, 185, 129, 0.16)' : undefined,
                      fontWeight: riemannTipo === op.id ? 'bold' : undefined,
                    }}
                  >
                    {op.label}
                  </button>
                ))}
              </div>

              <Formula
                block
                tex={
                  gActiva && riemannModo === 'entre'
                    ? `\\int_{${intAFmt.tex}}^{${intBFmt.tex}} [f(x) - g(x)]\\,dx ${operadorResultadoIntegral(datosIntegral.integralDiferencia)} ${texResultadoIntegral(datosIntegral.integralDiferencia)} \\qquad S_{${riemannNAjustado}} \\approx ${formatearDecimal(datosIntegral.sumaRiemann)}`
                    : `\\int_{${intAFmt.tex}}^{${intBFmt.tex}} f(x)\\,dx ${operadorResultadoIntegral(datosIntegral.integralExacta)} ${texResultadoIntegral(datosIntegral.integralExacta)} \\qquad S_{${riemannNAjustado}} \\approx ${formatearDecimal(datosIntegral.sumaRiemann)}`
                }
              />

              <div
                style={{
                  marginTop: '12px',
                  padding: '12px 14px',
                  borderRadius: '12px',
                  border: '1px solid #10b981',
                  background: 'rgba(16, 185, 129, 0.12)',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: '11.5px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: '#10b981',
                    fontWeight: 'bold',
                    marginBottom: '4px',
                  }}
                >
                  Área geométrica total de f(x)
                </div>
                <div style={{ fontSize: '1.2em' }}>
                  <Formula
                    block
                    tex={`A = \\int_{${intAFmt.tex}}^{${intBFmt.tex}} |f(x)|\\,dx ${operadorResultadoIntegral(datosIntegral.areaTotal)} ${texResultadoIntegral(datosIntegral.areaTotal)}`}
                  />
                </div>
              </div>

              {gActiva && (
                <div
                  style={{
                    marginTop: '10px',
                    padding: '12px 14px',
                    borderRadius: '12px',
                    border: '1px solid #fbbf24',
                    background: 'rgba(251, 191, 36, 0.12)',
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontSize: '11.5px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.07em',
                      color: '#fbbf24',
                      fontWeight: 'bold',
                      marginBottom: '4px',
                    }}
                  >
                    Área encerrada entre f(x) y g(x)
                  </div>
                  <div style={{ fontSize: '1.2em' }}>
                    <Formula
                      block
                      tex={`A_{f,g} = \\int_{${intAFmt.tex}}^{${intBFmt.tex}} |f(x) - g(x)|\\,dx ${operadorResultadoIntegral(datosIntegral.areaEntreCurvas)} ${texResultadoIntegral(datosIntegral.areaEntreCurvas)}`}
                    />
                  </div>
                </div>
              )}

              <div
                style={{
                  marginTop: '10px',
                  padding: '10px 14px',
                  borderRadius: '12px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: 'rgba(56, 189, 248, 0.08)',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: '11.5px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: '#38bdf8',
                    fontWeight: 'bold',
                    marginBottom: '4px',
                  }}
                >
                  Longitud de arco de f(x)
                </div>
                {Number.isFinite(datosIntegral.longitudArco) ? (
                  <Formula
                    block
                    tex={`L = \\int_{${intAFmt.tex}}^{${intBFmt.tex}} \\sqrt{1 + [f'(x)]^2}\\,dx ${operadorIgualdad(formatearExacto(datosIntegral.longitudArco))} ${formatearExacto(datosIntegral.longitudArco).tex}`}
                  />
                ) : (
                  <span style={{ fontSize: '13px', opacity: 0.85 }}>
                    No definida en este intervalo (discontinuidad o pendiente vertical).
                  </span>
                )}
              </div>
            </div>
          )}

          {/* 10. Polinomio de Taylor */}
          {activas.taylor && taylorDatos && (
            <div style={estiloTarjetaPanel('#ec4899')}>
              <h3 style={{ marginTop: 0, color: '#ec4899' }}>
                Aproximación por Polinomio de Taylor
              </h3>
              <SliderParametro
                simboloTex="c"
                descripcion="centro"
                value={taylorC}
                min={ejes.x.min}
                max={ejes.x.max}
                step={rangoSliderX.step}
                onChange={setTaylorC}
                color="#ec4899"
              />
              <SliderParametro
                simboloTex="n"
                descripcion="grado (máximo 12)"
                value={taylorDatos.grado}
                min={0}
                max={MAX_TAYLOR_GRADO}
                step={1}
                onChange={(v) =>
                  setTaylorGrado(Math.max(0, Math.min(MAX_TAYLOR_GRADO, Math.round(v))))
                }
                color="#ec4899"
              />
              <Formula
                block
                tex={`P_{${taylorDatos.grado}}(x) ${taylorDatos.exacto ? '=' : '\\approx'} ${taylorDatos.texPolinomio}`}
              />
              {taylorDatos.limitado && (
                <p style={{ fontSize: '12.5px', opacity: 0.8, marginBottom: 0 }}>
                  Esta función no es analítica en el centro: el polinomio se limitó a grado 8.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}