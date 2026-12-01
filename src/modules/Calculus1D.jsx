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
import { parse, derivative, complex } from 'mathjs'
import Formula from '../components/Formula'
import EditorEjes, { pasoLimpio } from '../components/EditorEjes'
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

const LIBRES_CUADRADO = [
  2, 3, 5, 6, 7, 10, 11, 13, 14, 15, 17, 19, 21, 22, 23, 26, 29, 30, 31, 33,
  34, 35, 37, 38, 39, 41, 42, 43, 46, 47,
]
const NO_CUBOS = [2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15, 17, 18, 19, 20]
const DENOMS_NO_DECIMALES = [3, 6, 7, 9, 11, 12, 13, 14, 15, 18, 21, 22, 24, 27, 30]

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

function formatearExacto(n, { preferirDecimal = false } = {}) {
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

  const tol = 1e-8

  // 1. Enteros exactos
  const entero = Math.round(n)
  if (Math.abs(n - entero) < tol) {
    const s = String(entero)
    return { texto: s, tex: s }
  }

  // 2. Múltiplos y fracciones de π
  const ratioPi = n / Math.PI
  for (let q = 1; q <= 12; q++) {
    const p = Math.round(ratioPi * q)
    if (p !== 0 && Math.abs(p) <= 24 && Math.abs(ratioPi - p / q) < tol) {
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

  // 3. Múltiplos y fracciones de e
  const ratioE = n / Math.E
  for (let q = 1; q <= 8; q++) {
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

  // 4. Radicales cuadráticos p·√d / q
  for (const d of LIBRES_CUADRADO) {
    const r = Math.sqrt(d)
    const ratio = n / r
    for (let q = 1; q <= 12; q++) {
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

  // 5. Irracionales cuadráticos (a ± √d) / q
  for (const d of [2, 3, 5, 6, 7, 10, 11, 13, 15, 17, 21, 29, 33, 37]) {
    const r = Math.sqrt(d)
    for (let q = 1; q <= 6; q++) {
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

  // 6. Raíces cúbicas ±∛d
  for (const d of NO_CUBOS) {
    const c = Math.cbrt(d)
    if (Math.abs(Math.abs(n) - c) < tol) {
      const signo = n < 0 ? '-' : ''
      return {
        texto: `${signo}∛${d}`,
        tex: `${signo}\\sqrt[3]{${d}}`,
      }
    }
  }

  // 7. Logaritmos naturales exactos ±ln(k)
  for (let k = 2; k <= 20; k++) {
    const lk = Math.log(k)
    if (Math.abs(Math.abs(n) - lk) < tol) {
      const signo = n < 0 ? '-' : ''
      return {
        texto: `${signo}ln(${k})`,
        tex: `${signo}\\ln(${k})`,
      }
    }
  }

  // 8. Fracciones exactas p/q
  const esDecimalCorto =
    Math.abs(n * 10000 - Math.round(n * 10000)) < 1e-6

  if (!preferirDecimal && !esDecimalCorto) {
    for (const q of DENOMS_NO_DECIMALES) {
      const p = Math.round(n * q)
      if (p !== 0 && Math.abs(p) <= 200 && Math.abs(n - p / q) < tol) {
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

  // 9. Decimal limpio
  const limpio = Number(n.toPrecision(8))
  let str = limpio.toString()
  if (str.includes('e')) {
    str = limpio.toFixed(8).replace(/\.?0+$/, '')
  }
  return { texto: str, tex: str }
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

function encontrarCeros(fn, xMin, xMax, muestras = 1200, excluirCercaDe = []) {
  const ceros = []
  const xs = construirMallaHibrida(xMin, xMax, muestras)
  const ys = xs.map((x) => fn(x))

  const cercaDeExcluido = (r) =>
    excluirCercaDe.some((v) => Math.abs(v - r) < 2e-3)

  const agregar = (r) => {
    const limpia = Math.abs(r) < 1e-12 ? 0 : r
    if (cercaDeExcluido(limpia)) return
    if (!ceros.some((z) => Math.abs(z - limpia) < 1e-4)) ceros.push(limpia)
  }

  // Raíces con cambio de signo
  for (let i = 1; i < xs.length; i++) {
    const prevY = ys[i - 1]
    const y = ys[i]
    if (!Number.isFinite(prevY) || !Number.isFinite(y)) continue

    if (Math.abs(y) < 1e-11) {
      agregar(xs[i])
    } else if (prevY * y < 0 && Math.abs(y - prevY) < 50) {
      const raiz = biseccion(fn, xs[i - 1], xs[i])
      const val = fn(raiz)
      if (Number.isFinite(val) && Math.abs(val) < 1e-4) agregar(raiz)
    }
  }

  // Raíces de multiplicidad par (tocan el eje sin cruzarlo): mínimos locales de |f| ≈ 0
  for (let i = 1; i < xs.length - 1; i++) {
    const a = Math.abs(ys[i - 1])
    const b = Math.abs(ys[i])
    const c = Math.abs(ys[i + 1])
    if (![a, b, c].every(Number.isFinite)) continue

    if (b <= a && b <= c && b > 1e-11 && ys[i - 1] * ys[i] > 0 && ys[i] * ys[i + 1] > 0) {
      let lo = xs[i - 1]
      let hi = xs[i + 1]
      for (let k = 0; k < 60; k++) {
        const m1 = lo + (hi - lo) / 3
        const m2 = hi - (hi - lo) / 3
        if (Math.abs(fn(m1)) < Math.abs(fn(m2))) hi = m2
        else lo = m1
      }
      const r = (lo + hi) / 2
      if (Math.abs(fn(r)) < 1e-9) agregar(r)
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
    if (!Number.isFinite(y)) return 0
    return Math.abs(y) > 1e8 ? 0 : 1 / y
  }

  const xs = construirMallaHibrida(xMin, xMax, 1400)

  for (let i = 1; i < xs.length; i++) {
    const prevX = xs[i - 1]
    const x = xs[i]
    const prevInv = invFn(prevX)
    const inv = invFn(x)
    const yActual = fn(x)
    const yPrev = fn(prevX)

    if (
      (!Number.isFinite(yActual) && Number.isFinite(yPrev)) ||
      (prevInv * inv <= 0 &&
        (Math.abs(yActual) > 12 || Math.abs(yPrev) > 12))
    ) {
      const polo = biseccion(invFn, prevX, x)
      const izq = Math.abs(fn(polo - 1e-5))
      const der = Math.abs(fn(polo + 1e-5))
      if ((!Number.isFinite(izq) || izq > 40) || (!Number.isFinite(der) || der > 40)) {
        const limpio = Math.abs(polo) < 1e-10 ? 0 : polo
        if (!verticales.some((v) => Math.abs(v - limpio) < 1e-3)) {
          verticales.push(limpio)
        }
      }
    }
  }

  verticales.sort((a, b) => a - b)

  for (const signo of [1, -1]) {
    const x1 = signo * 1e4
    const x2 = signo * 1e5
    const y1 = fn(x1)
    const y2 = fn(x2)

    if (Number.isFinite(y1) && Number.isFinite(y2) && Math.abs(y2) < 1e6) {
      if (Math.abs(y2 - y1) < 1e-4) {
        const L = Math.abs(y2) < 1e-7 ? 0 : y2
        if (!horizontales.some((h) => Math.abs(h.y - L) < 1e-3)) {
          horizontales.push({ y: L, lado: signo > 0 ? '+\\infty' : '-\\infty' })
        }
        continue
      }
    }

    if (Number.isFinite(y1) && Number.isFinite(y2)) {
      const m1 = y1 / x1
      const m2 = y2 / x2
      if (
        Number.isFinite(m2) &&
        Math.abs(m2) > 1e-4 &&
        Math.abs(m2) < 1e4 &&
        Math.abs(m2 - m1) < 1e-5
      ) {
        const b1 = y1 - m2 * x1
        const b2 = y2 - m2 * x2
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

function formatearIntervalosTex(intervalos, xMin, xMax) {
  if (intervalos.length === 0) return '\\emptyset'
  return intervalos
    .map(([a, b]) => {
      const izq =
        Math.abs(a - xMin) < 1e-3 ? '-\\infty' : formatearExacto(a).tex
      const der =
        Math.abs(b - xMax) < 1e-3 ? '+\\infty' : formatearExacto(b).tex
      return `\\left(${izq},\\, ${der}\\right)`
    })
    .join(' \\cup ')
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

    // También estimar posibles períodos a partir de ceros consecutivos
    const cerosLocales = encontrarCeros(fnRaw, -15, 15, 600, [])
    for (let i = 1; i < cerosLocales.length; i++) {
      const diff = cerosLocales[i] - cerosLocales[i - 1]
      if (diff > 0.15 && diff < 25) {
        candidatos.push(diff, 2 * diff)
      }
    }

    candidatos.sort((a, b) => a - b)

    const muestrasPer = [
      -13.2, -9.8, -6.4, -4.1, -2.3, -0.9, 0.2, 1.3, 2.7, 4.5, 6.9, 9.1, 12.4,
    ]

    for (const T of candidatos) {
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
    return Number.isFinite(y) && Math.abs(y) < 1e6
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
        value={Math.max(sliderMin, Math.min(sliderMax, value))}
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
// CALCULADORA CIENTÍFICA (FÓRMULA ÚNICA, POR TRAMOS Y SEGUNDA FUNCIÓN g(x))
// ============================================================================

const FUNCIONES_VISOR = [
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
  { raw: 'abs(', vis: '|' },
  { raw: 'ln(', vis: 'ln(' },
  { raw: 'exp(', vis: 'exp(' },
  { raw: 'pi', vis: 'π' },
]

function buscarCierreParentesis(expr, inicioContenido, fin) {
  let nivel = 1
  for (let p = inicioContenido; p < fin; p++) {
    if (expr[p] === '(') nivel++
    else if (expr[p] === ')') {
      nivel--
      if (nivel === 0) return p
    }
  }
  return -1
}

function renderizarSegmentoVisor(expr, inicio, fin, cursor) {
  const elementos = []
  let i = inicio

  const renderCursorSi = (pos) =>
    cursor === pos ? <span key={`cur-${pos}`} className="calc-cursor" /> : null

  while (i < fin) {
    if (expr[i] === '^') {
      const inicioCaret = i
      i++
      const supStart = i
      let supEnd = i

      if (i < fin) {
        if (expr[i] === '(') {
          let nivel = 0
          while (supEnd < fin) {
            if (expr[supEnd] === '(') nivel++
            if (expr[supEnd] === ')') nivel--
            supEnd++
            if (nivel === 0) break
          }
        } else {
          if (expr[supEnd] === '-' || expr[supEnd] === '+') {
            supEnd++
          }
          while (supEnd < fin && /[0-9a-zA-Zπ.^]/.test(expr[supEnd])) {
            if (expr[supEnd] === '^') {
              supEnd = fin
              break
            }
            supEnd++
          }
        }
      }

      const supHijos = []
      if (cursor === supStart) {
        supHijos.push(<span key={`cur-${supStart}`} className="calc-cursor" />)
      }

      if (supStart === supEnd) {
        supHijos.push(
          <span
            key={`box-${supStart}`}
            style={{
              display: 'inline-block',
              width: '10px',
              height: '13px',
              border: '1px dashed rgba(56, 189, 248, 0.75)',
              borderRadius: '2px',
              marginLeft: '1px',
            }}
          />
        )
      } else {
        supHijos.push(...renderizarSegmentoVisor(expr, supStart, supEnd, cursor))
      }

      elementos.push(
        <span
          key={`sup-${inicioCaret}`}
          data-pos={inicioCaret}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            verticalAlign: 'super',
            fontSize: '0.74em',
            lineHeight: 1,
            position: 'relative',
            top: '-0.38em',
            marginLeft: '1px',
          }}
        >
          {supHijos}
        </span>
      )

      i = supEnd
      continue
    }

    // Valor absoluto abs(...) renderizado como |...|
    if (expr.startsWith('abs(', i) && i + 4 <= fin) {
      const inicioAbs = i
      const contenidoStart = i + 4
      const cierrePos = buscarCierreParentesis(expr, contenidoStart, fin)

      elementos.push(
        <span
          key={`abs-l-${inicioAbs}`}
          data-pos={inicioAbs}
          style={{ color: '#c084fc', fontWeight: 500, padding: '0 1px' }}
        >
          |
        </span>
      )

      if (cierrePos !== -1) {
        elementos.push(renderCursorSi(contenidoStart))
        elementos.push(
          ...renderizarSegmentoVisor(expr, contenidoStart, cierrePos, cursor)
        )
        elementos.push(
          <span
            key={`abs-r-${cierrePos}`}
            data-pos={cierrePos}
            style={{ color: '#c084fc', fontWeight: 500, padding: '0 1px' }}
          >
            |
          </span>
        )
        i = cierrePos + 1
        elementos.push(renderCursorSi(i))
      } else {
        i = contenidoStart
        elementos.push(renderCursorSi(i))
      }
      continue
    }

    const fnMatch = FUNCIONES_VISOR.find((f) => expr.startsWith(f.raw, i))
    if (fnMatch && i + fnMatch.raw.length <= fin) {
      const inicioFn = i
      const finFn = i + fnMatch.raw.length
      elementos.push(
        <span
          key={`fn-${inicioFn}`}
          data-pos={inicioFn}
          style={{
            color: fnMatch.vis === 'π' ? '#38bdf8' : '#c084fc',
            fontStyle: fnMatch.vis === 'π' ? 'italic' : 'normal',
          }}
        >
          {fnMatch.vis}
        </span>
      )
      i = finFn
      elementos.push(renderCursorSi(i))
      continue
    }

    const pos = i
    const ch = expr[i]
    let displayCh = ch
    let color = 'inherit'
    let fontStyle = 'normal'

    if (ch === '*') {
      displayCh = '·'
      color = '#fbbf24'
    } else if (ch === '/') {
      displayCh = '÷'
      color = '#fbbf24'
    } else if (ch === '-') {
      displayCh = '−'
      color = '#fbbf24'
    } else if (ch === '+' || ch === '(' || ch === ')') {
      color = '#fbbf24'
    } else if (ch === 'x' || ch === 'e') {
      color = '#38bdf8'
      fontStyle = 'italic'
    }

    elementos.push(
      <span
        key={`ch-${pos}`}
        data-pos={pos}
        style={{ color, fontStyle, padding: '0 0.5px' }}
      >
        {displayCh}
      </span>
    )
    i++
    elementos.push(renderCursorSi(i))
  }

  return elementos
}

const TECLAS_CALCULADORA = [
  [
    { label: 'x', insert: 'x', cursorOffset: 0, tipo: 'var' },
    { label: 'π', insert: 'pi', cursorOffset: 0, tipo: 'var' },
    { label: 'e', insert: 'e', cursorOffset: 0, tipo: 'var' },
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
    { label: '1/□', insert: '1/()', cursorOffset: -1, tipo: 'fn' },
    { label: '÷', insert: '/', cursorOffset: 0, tipo: 'op' },
  ],
  [
    { label: 'sen', insert: 'sen()', cursorOffset: -1, tipo: 'fn' },
    { label: 'cos', insert: 'cos()', cursorOffset: -1, tipo: 'fn' },
    { label: 'tg', insert: 'tg()', cursorOffset: -1, tipo: 'fn' },
    { label: '7', insert: '7', cursorOffset: 0, tipo: 'num' },
    { label: '8', insert: '8', cursorOffset: 0, tipo: 'num' },
    { label: '9', insert: '9', cursorOffset: 0, tipo: 'num' },
    { label: '×', insert: '*', cursorOffset: 0, tipo: 'op' },
  ],
  [
    { label: 'ln', insert: 'ln()', cursorOffset: -1, tipo: 'fn' },
    { label: 'log', insert: 'log10()', cursorOffset: -1, tipo: 'fn' },
    { label: 'eˣ', insert: 'exp()', cursorOffset: -1, tipo: 'fn' },
    { label: '4', insert: '4', cursorOffset: 0, tipo: 'num' },
    { label: '5', insert: '5', cursorOffset: 0, tipo: 'num' },
    { label: '6', insert: '6', cursorOffset: 0, tipo: 'num' },
    { label: '−', insert: '-', cursorOffset: 0, tipo: 'op' },
  ],
  [
    { label: 'arcsen', insert: 'arcsen()', cursorOffset: -1, tipo: 'fn' },
    { label: 'arccos', insert: 'arccos()', cursorOffset: -1, tipo: 'fn' },
    { label: 'arctg', insert: 'arctg()', cursorOffset: -1, tipo: 'fn' },
    { label: '1', insert: '1', cursorOffset: 0, tipo: 'num' },
    { label: '2', insert: '2', cursorOffset: 0, tipo: 'num' },
    { label: '3', insert: '3', cursorOffset: 0, tipo: 'num' },
    { label: '+', insert: '+', cursorOffset: 0, tipo: 'op' },
  ],
  [
    { label: '(', insert: '(', cursorOffset: 0, tipo: 'op' },
    { label: ')', insert: ')', cursorOffset: 0, tipo: 'op' },
    { label: '0', insert: '0', cursorOffset: 0, tipo: 'num', span: 3 },
    { label: '.', insert: '.', cursorOffset: 0, tipo: 'num', span: 2 },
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

  const cursorSeguro = Math.max(0, Math.min(cursor, exprActiva.length))

  const insertarEnCursor = useCallback(
    (texto, offset = 0) => {
      const pos = Math.max(0, Math.min(cursorSeguro, exprActiva.length))
      if (texto === ')' && exprActiva[pos] === ')') {
        setCursor(pos + 1)
        return
      }
      const nueva = exprActiva.slice(0, pos) + texto + exprActiva.slice(pos)
      const siguientePos = Math.max(
        0,
        Math.min(pos + texto.length + offset, nueva.length)
      )
      actualizarExprActiva(nueva)
      setCursor(siguientePos)
    },
    [exprActiva, cursorSeguro, actualizarExprActiva]
  )

  const insertarPotencia = useCallback(
    (expStr) => {
      const pos = Math.max(0, Math.min(cursorSeguro, exprActiva.length))
      const antes = exprActiva.slice(0, pos)
      if (antes.endsWith('^')) {
        if (expStr) {
          insertarEnCursor(expStr, 0)
        }
        return
      }
      const necesitaBase = pos === 0 || /[+\-*/(^]$/.test(antes)
      const prefijo = necesitaBase ? 'x^' : '^'
      insertarEnCursor(prefijo + expStr, 0)
    },
    [exprActiva, cursorSeguro, insertarEnCursor]
  )

  const borrarAtras = useCallback(() => {
    const pos = Math.max(0, Math.min(cursorSeguro, exprActiva.length))
    if (pos === 0) return

    const antes = exprActiva.slice(0, pos)
    if (antes.endsWith('abs()')) {
      const inicioToken = pos - 5
      actualizarExprActiva(exprActiva.slice(0, inicioToken) + exprActiva.slice(pos))
      setCursor(inicioToken)
      return
    }

    const tokenAntes = FUNCIONES_VISOR.find((f) => antes.endsWith(f.raw))

    if (tokenAntes) {
      const inicioToken = pos - tokenAntes.raw.length
      const tieneCierreVacio =
        tokenAntes.raw.endsWith('(') && exprActiva[pos] === ')'
      const finBorrado = tieneCierreVacio ? pos + 1 : pos
      const nueva = exprActiva.slice(0, inicioToken) + exprActiva.slice(finBorrado)
      actualizarExprActiva(nueva)
      setCursor(inicioToken)
      return
    }

    if (exprActiva[pos - 1] === '(' && exprActiva[pos] === ')') {
      const nueva = exprActiva.slice(0, pos - 1) + exprActiva.slice(pos + 1)
      actualizarExprActiva(nueva)
      setCursor(pos - 1)
      return
    }

    const nueva = exprActiva.slice(0, pos - 1) + exprActiva.slice(pos)
    actualizarExprActiva(nueva)
    setCursor(pos - 1)
  }, [exprActiva, cursorSeguro, actualizarExprActiva])

  const borrarAdelante = useCallback(() => {
    const pos = Math.max(0, Math.min(cursorSeguro, exprActiva.length))
    if (pos >= exprActiva.length) return

    const despues = exprActiva.slice(pos)
    const tokenDespues = FUNCIONES_VISOR.find((f) => despues.startsWith(f.raw))
    if (tokenDespues) {
      const finToken = pos + tokenDespues.raw.length
      const tieneCierreVacio =
        tokenDespues.raw.endsWith('(') && exprActiva[finToken] === ')'
      const nueva =
        exprActiva.slice(0, pos) +
        exprActiva.slice(tieneCierreVacio ? finToken + 1 : finToken)
      actualizarExprActiva(nueva)
      return
    }

    const nueva = exprActiva.slice(0, pos) + exprActiva.slice(pos + 1)
    actualizarExprActiva(nueva)
  }, [exprActiva, cursorSeguro, actualizarExprActiva])

  const moverIzquierda = useCallback(() => {
    const pos = Math.max(0, Math.min(cursorSeguro, exprActiva.length))
    if (pos === 0) return
    const antes = exprActiva.slice(0, pos)
    const tokenAntes = FUNCIONES_VISOR.find((f) => antes.endsWith(f.raw))
    setCursor(tokenAntes ? pos - tokenAntes.raw.length : pos - 1)
  }, [exprActiva, cursorSeguro])

  const moverDerecha = useCallback(() => {
    const pos = Math.max(0, Math.min(cursorSeguro, exprActiva.length))
    if (pos >= exprActiva.length) return
    const despues = exprActiva.slice(pos)
    const tokenDespues = FUNCIONES_VISOR.find((f) => despues.startsWith(f.raw))
    setCursor(tokenDespues ? pos + tokenDespues.raw.length : pos + 1)
  }, [exprActiva, cursorSeguro])

  useEffect(() => {
    const onGlobalKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return

      const activo = document.activeElement
      const tag = activo?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        return
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        moverIzquierda()
        return
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        moverDerecha()
        return
      }
      if (e.key === 'Home') {
        e.preventDefault()
        setCursor(0)
        return
      }
      if (e.key === 'End') {
        e.preventDefault()
        setCursor(exprActiva.length)
        return
      }
      if (e.key === 'Backspace') {
        e.preventDefault()
        borrarAtras()
        return
      }
      if (e.key === 'Delete') {
        e.preventDefault()
        borrarAdelante()
        return
      }
      if (e.key === '|') {
        e.preventDefault()
        if (exprActiva[cursorSeguro] === ')') {
          setCursor(cursorSeguro + 1)
        } else {
          insertarEnCursor('abs()', -1)
        }
        return
      }
      if (e.key.length === 1 && /[0-9a-zA-Z+\-*/^().]/.test(e.key)) {
        e.preventDefault()
        if (e.key === '(') {
          insertarEnCursor('()', -1)
        } else if (e.key === '^') {
          insertarPotencia('')
        } else {
          insertarEnCursor(e.key, 0)
        }
      }
    }

    window.addEventListener('keydown', onGlobalKeyDown)
    return () => window.removeEventListener('keydown', onGlobalKeyDown)
  }, [
    exprActiva,
    cursorSeguro,
    moverIzquierda,
    moverDerecha,
    borrarAtras,
    borrarAdelante,
    insertarEnCursor,
    insertarPotencia,
  ])

  const manejarTeclaBoton = (tecla, e) => {
    e?.currentTarget?.blur()

    if (tecla.action === 'clear') {
      actualizarExprActiva('')
      setCursor(0)
      return
    }
    if (tecla.action === 'backspace') {
      borrarAtras()
      return
    }
    if (tecla.action === 'left') {
      moverIzquierda()
      return
    }
    if (tecla.action === 'right') {
      moverDerecha()
      return
    }
    if (tecla.action === 'pow2') {
      insertarPotencia('2')
      return
    }
    if (tecla.action === 'pown') {
      insertarPotencia('')
      return
    }
    insertarEnCursor(tecla.insert, tecla.cursorOffset || 0)
  }

  const manejarClicFilaVisor = (e, nuevoObjetivo, textoFila) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
    setObjetivo(nuevoObjetivo)
    const target = e.target.closest('[data-pos]')
    if (!target) {
      setCursor(textoFila.length)
      return
    }
    const pos = Number(target.getAttribute('data-pos'))
    const rect = target.getBoundingClientRect()
    const mitad = rect.left + rect.width / 2
    const despues = textoFila.slice(pos)
    const token = FUNCIONES_VISOR.find((f) => despues.startsWith(f.raw))
    const salto = token ? token.raw.length : 1
    setCursor(e.clientX > mitad ? Math.min(textoFila.length, pos + salto) : pos)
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
  { nombre: 'Cúbica', tex: 'x^3 - 3x', expr: 'x^3 - 3*x' },
  { nombre: 'Racional', tex: '\\frac{2x^2 - 2}{x^2 - 4}', expr: '(2*x^2 - 2) / (x^2 - 4)' },
  { nombre: 'Trigonométrica', tex: '\\operatorname{sen}(x) + \\frac{1}{2}\\cos(2x)', expr: 'sen(x) + 0.5*cos(2*x)' },
  { nombre: 'Gaussiana', tex: '4e^{-0.5x^2}', expr: '4 * exp(-0.5 * x^2)' },
  { nombre: 'Logarítmica', tex: '\\ln(x + 3)', expr: 'ln(x + 3)' },
  {
    nombre: 'A trozos',
    tex: '\\begin{cases} x+2, & x<0 \\\\ x^2-1, & x\\ge 0 \\end{cases}',
    piecewise: {
      cantidad: 2,
      exprs: ['x + 2', 'x^2 - 1', '3'],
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

export default function Calculus1D() {
  const [expr, setExpr] = useEstadoPersistente('calc-expr', 'x^3 - 3*x')
  const [modoTramos, setModoTramos] = useEstadoPersistente('calc-modo-tramos', false)
  const [tramosConfig, setTramosConfig] = useEstadoPersistente('calc-tramos-cfg', {
    cantidad: 2,
    exprs: ['x + 2', 'x^2 - 1', '3'],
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

  // Dominio fijo de análisis: no cambia al arrastrar o hacer zoom en el gráfico
  const analXMin = Math.min(ejes.x.min, -50)
  const analXMax = Math.max(ejes.x.max, 50)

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
    const rMin = Math.min(analXMin, liveXMin)
    const rMax = Math.max(analXMax, liveXMax)
    if (rMin === analXMin && rMax === analXMax) return asintotas.verticales
    return detectarAsintotas(evalFRaw, rMin, rMax).verticales.filter(
      (v) => !cortesTramosActivos.some((c) => Math.abs(v - c) < 1e-3)
    )
  }, [analisisExpr, modoTramos, analXMin, analXMax, liveXMin, liveXMax, asintotas.verticales, cortesTramosActivos])

  const verticalesGraficoG = useMemo(() => {
    if (!gActiva || analisisG.error) return []
    const rMin = Math.min(analXMin, liveXMin)
    const rMax = Math.max(analXMax, liveXMax)
    if (rMin === analXMin && rMax === analXMax) return asintotasG.verticales
    return detectarAsintotas(evalGRaw, rMin, rMax).verticales
  }, [gActiva, analisisG, analXMin, analXMax, liveXMin, liveXMax, asintotasG.verticales])

  const ramasContinuas = useMemo(() => {
    const rMin = Math.min(analXMin, liveXMin)
    const rMax = Math.max(analXMax, liveXMax)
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
    const rMin = Math.min(analXMin, liveXMin)
    const rMax = Math.max(analXMax, liveXMax)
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

  const raices = useMemo(() => {
    if (!activas.punto || (analisisExpr.error && !modoTramos)) return []
    const encontradas = encontrarCeros(evalFRaw, analXMin, analXMax, 1200, asintotas.verticales)
    // Incluir también raíces exactas que caigan justo en un corte de tramo
    for (const c of cortesTramosActivos) {
      const yc = evalFRaw(c)
      if (Number.isFinite(yc) && Math.abs(yc) < 1e-9) {
        if (!encontradas.some((r) => Math.abs(r - c) < 1e-4)) {
          encontradas.push(c)
        }
      }
    }
    return encontradas.sort((a, b) => a - b)
  }, [activas.punto, analisisExpr, modoTramos, tramosConfig, analisisTramos, analXMin, analXMax, asintotas.verticales, cortesTramosActivos])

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

  const extremos = useMemo(() => {
    const necesita = activas.extremos || activas.monotonia || activas.concavidad
    if (!necesita || (analisisExpr.error && !modoTramos)) {
      return { maximos: [], minimos: [], inflexiones: [], criticos: [] }
    }
    const excluir = [...asintotas.verticales, ...cortesTramosActivos]
    const criticos = encontrarCeros(evalD1Raw, analXMin, analXMax, 1200, excluir)
    const maximos = []
    const minimos = []

    for (const xc of criticos) {
      const yc = evalFRaw(xc)
      const d2 = evalD2Raw(xc)
      if (!Number.isFinite(yc) || !Number.isFinite(d2)) continue
      if (d2 < -1e-4) maximos.push([xc, yc])
      else if (d2 > 1e-4) minimos.push([xc, yc])
    }

    // Detectar también extremos en vértices continuos de funciones a trozos
    for (const c of cortesTramosActivos) {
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

    const candInf = encontrarCeros(evalD2Raw, analXMin, analXMax, 1200, excluir)
    const inflexiones = []
    const h = 1e-3
    for (const xi of candInf) {
      const yi = evalFRaw(xi)
      const izq = evalD2Raw(xi - h)
      const der = evalD2Raw(xi + h)
      if (Number.isFinite(yi) && Number.isFinite(izq) && Number.isFinite(der) && izq * der < 0) {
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
    asintotas.verticales,
    cortesTramosActivos,
  ])

  const dominioImagenDatos = useMemo(() => {
    if (!activas.dominioImagen || (analisisExpr.error && !modoTramos)) return null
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
    analisisExpr,
    modoTramos,
    tramosConfig,
    analisisTramos,
    analXMin,
    analXMax,
    asintotas,
    cortesTramosActivos,
  ])

  const evaluarSignoEnSubintervalo = (evalDerivRaw, a, b) => {
    const esBordeIzq = Math.abs(a - analXMin) < 1e-4
    const esBordeDer = Math.abs(b - analXMax) < 1e-4
    const ancho = b - a
    const candidatos = []

    if (esBordeIzq && esBordeDer) {
      candidatos.push(0, (a + b) / 2)
    } else if (esBordeIzq) {
      candidatos.push(
        b - Math.min(1, ancho * 0.25),
        b - Math.min(0.1, ancho * 0.05),
        (a + b) / 2
      )
    } else if (esBordeDer) {
      candidatos.push(
        a + Math.min(1, ancho * 0.25),
        a + Math.min(0.1, ancho * 0.05),
        (a + b) / 2
      )
    } else {
      candidatos.push((a + b) / 2, a + ancho * 0.25, a + ancho * 0.75)
    }

    for (const xp of candidatos) {
      if (xp <= a || xp >= b) continue
      const y = evalFRaw(xp)
      const d = evalDerivRaw(xp)
      if (Number.isFinite(y) && Number.isFinite(d) && Math.abs(d) > 1e-6) {
        return d
      }
    }
    return NaN
  }

  const monotoniaDatos = useMemo(() => {
    if (!activas.monotonia || (analisisExpr.error && !modoTramos)) {
      return { creciente: [], decreciente: [] }
    }
    const rupturasTotales = [...asintotas.verticales, ...cortesTramosActivos]
    const cortes = [
      analXMin,
      ...extremos.criticos,
      ...rupturasTotales,
      analXMax,
    ]
      .filter((x) => x >= analXMin && x <= analXMax)
      .sort((a, b) => a - b)

    const unicos = cortes.filter(
      (x, idx) => idx === 0 || Math.abs(x - cortes[idx - 1]) > 1e-4
    )

    const creciente = []
    const decreciente = []

    for (let i = 0; i < unicos.length - 1; i++) {
      const a = unicos[i]
      const b = unicos[i + 1]
      const d1 = evaluarSignoEnSubintervalo(evalD1Raw, a, b)
      if (!Number.isFinite(d1)) continue

      if (d1 > 1e-5) {
        if (
          creciente.length > 0 &&
          Math.abs(creciente[creciente.length - 1][1] - a) < 1e-4 &&
          !rupturasTotales.some((v) => Math.abs(v - a) < 1e-3)
        ) {
          creciente[creciente.length - 1][1] = b
        } else {
          creciente.push([a, b])
        }
      } else if (d1 < -1e-5) {
        if (
          decreciente.length > 0 &&
          Math.abs(decreciente[decreciente.length - 1][1] - a) < 1e-4 &&
          !rupturasTotales.some((v) => Math.abs(v - a) < 1e-3)
        ) {
          decreciente[decreciente.length - 1][1] = b
        } else {
          decreciente.push([a, b])
        }
      }
    }

    return { creciente, decreciente }
  }, [activas.monotonia, analisisExpr, modoTramos, tramosConfig, analisisTramos, extremos, asintotas, cortesTramosActivos, analXMin, analXMax])

  const concavidadDatos = useMemo(() => {
    if (!activas.concavidad || (analisisExpr.error && !modoTramos)) {
      return { haciaArriba: [], haciaAbajo: [] }
    }
    const rupturasTotales = [...asintotas.verticales, ...cortesTramosActivos]
    const cortes = [
      analXMin,
      ...extremos.inflexiones.map(([x]) => x),
      ...rupturasTotales,
      analXMax,
    ]
      .filter((x) => x >= analXMin && x <= analXMax)
      .sort((a, b) => a - b)

    const unicos = cortes.filter(
      (x, idx) => idx === 0 || Math.abs(x - cortes[idx - 1]) > 1e-4
    )

    const haciaArriba = []
    const haciaAbajo = []

    for (let i = 0; i < unicos.length - 1; i++) {
      const a = unicos[i]
      const b = unicos[i + 1]
      const d2 = evaluarSignoEnSubintervalo(evalD2Raw, a, b)
      if (!Number.isFinite(d2)) continue

      if (d2 > 1e-5) {
        if (
          haciaArriba.length > 0 &&
          Math.abs(haciaArriba[haciaArriba.length - 1][1] - a) < 1e-4 &&
          !rupturasTotales.some((v) => Math.abs(v - a) < 1e-3)
        ) {
          haciaArriba[haciaArriba.length - 1][1] = b
        } else {
          haciaArriba.push([a, b])
        }
      } else if (d2 < -1e-5) {
        if (
          haciaAbajo.length > 0 &&
          Math.abs(haciaAbajo[haciaAbajo.length - 1][1] - a) < 1e-4 &&
          !rupturasTotales.some((v) => Math.abs(v - a) < 1e-3)
        ) {
          haciaAbajo[haciaAbajo.length - 1][1] = b
        } else {
          haciaAbajo.push([a, b])
        }
      }
    }

    return { haciaArriba, haciaAbajo }
  }, [activas.concavidad, analisisExpr, modoTramos, tramosConfig, analisisTramos, extremos, asintotas, cortesTramosActivos, analXMin, analXMax])

  const riemannNAjustado = Math.max(1, Math.min(MAX_RIEMANN_N, Math.round(riemannN)))

  const datosIntegral = useMemo(() => {
    if (!activas.integrales || (analisisExpr.error && !modoTramos)) return null
    const a = Math.min(intA, intB)
    const b = Math.max(intA, intB)
    const signo = intA <= intB ? 1 : -1

    if (Math.abs(b - a) < 1e-9) {
      return {
        rectangsVisuales: [],
        sumaRiemann: 0,
        integralExacta: 0,
        areaTotal: 0,
        integralDiferencia: 0,
        areaEntreCurvas: 0,
        longitudArco: 0,
      }
    }

    const usarEntreCurvas = gActiva && !analisisG.error && riemannModo === 'entre'
    const N = riemannNAjustado
    const dx = (b - a) / N
    let sumaRiemann = 0
    const rectangsVisuales = []

    for (let i = 0; i < N; i++) {
      const xL = a + i * dx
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

    const M = 600
    const hs = (b - a) / M
    let simp = 0
    let area = 0
    let simpDiff = 0
    let areaEntre = 0
    let simpArco = 0
    let arcoValido = true

    // Si hay una asíntota vertical dentro de (a, b), la longitud de arco diverge
    if (asintotas.verticales.some((v) => v > a + 1e-5 && v < b - 1e-5)) {
      arcoValido = false
    }

    for (let i = 0; i <= M; i++) {
      const x = a + i * hs
      const y = evalFRaw(x)
      const yg = gActiva && !analisisG.error ? evalGRaw(x) : 0
      const d1 = evalD1Raw(x)
      const peso = i === 0 || i === M ? 1 : i % 2 === 1 ? 4 : 2

      if (Number.isFinite(y) && Math.abs(y) < limiteVertical) {
        simp += peso * y
        area += peso * Math.abs(y)
        if (Number.isFinite(yg) && Math.abs(yg) < limiteVertical) {
          simpDiff += peso * (y - yg)
          areaEntre += peso * Math.abs(y - yg)
        }
      }

      if (arcoValido) {
        if (Number.isFinite(d1) && Math.abs(d1) < 1e6) {
          simpArco += peso * Math.hypot(1, d1)
        } else {
          // Si es un punto de esquina aislado en función a trozos, aproximar lateralmente
          const dAlt = evalD1Raw(x + 1e-5)
          if (Number.isFinite(dAlt) && Math.abs(dAlt) < 1e6) {
            simpArco += peso * Math.hypot(1, dAlt)
          } else {
            arcoValido = false
          }
        }
      }
    }

    return {
      rectangsVisuales,
      sumaRiemann: signo * sumaRiemann,
      integralExacta: signo * ((hs / 3) * simp),
      areaTotal: (hs / 3) * area,
      integralDiferencia: signo * ((hs / 3) * simpDiff),
      areaEntreCurvas: (hs / 3) * areaEntre,
      longitudArco: arcoValido ? (hs / 3) * simpArco : NaN,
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
    riemannNAjustado,
    riemannTipo,
    limiteVertical,
    asintotas.verticales,
  ])

  const taylorDatos = useMemo(() => {
    if (!activas.taylor || (analisisExpr.error && !modoTramos)) return null
    const grado = Math.max(0, Math.min(20, Math.round(taylorGrado)))
    const coefs = []

    const piezaActivaTaylor = modoTramos
      ? analisisTramos[obtenerIndiceTramo(taylorC)]
      : analisisUnica

    let usoComplejo = !piezaActivaTaylor.error
    const M = 64
    const r = 0.5
    const muestrasComplejas = []

    if (usoComplejo) {
      try {
        for (let j = 0; j < M; j++) {
          const theta = (2 * Math.PI * j) / M
          const z = complex(taylorC + r * Math.cos(theta), r * Math.sin(theta))
          const fz = piezaActivaTaylor.comp.evaluate({ x: z })
          if (typeof fz === 'number' && Number.isFinite(fz)) {
            muestrasComplejas.push({ re: fz, im: 0 })
          } else if (
            fz &&
            typeof fz.re === 'number' &&
            Number.isFinite(fz.re) &&
            Number.isFinite(fz.im)
          ) {
            muestrasComplejas.push({ re: fz.re, im: fz.im })
          } else {
            usoComplejo = false
            break
          }
        }
      } catch {
        usoComplejo = false
      }
    }

    if (usoComplejo && muestrasComplejas.length === M) {
      for (let k = 0; k <= grado; k++) {
        if (k === 0) {
          const f0 = evalFRaw(taylorC)
          coefs.push(Number.isFinite(f0) ? f0 : 0)
          continue
        }
        let sumaRe = 0
        for (let j = 0; j < M; j++) {
          const ang = (-2 * Math.PI * j * k) / M
          const fz = muestrasComplejas[j]
          sumaRe += fz.re * Math.cos(ang) - fz.im * Math.sin(ang)
        }
        const ak = (sumaRe / M) / Math.pow(r, k)
        coefs.push(Number.isFinite(ak) ? ak : 0)
      }
    } else {
      const h = 0.04
      for (let k = 0; k <= grado; k++) {
        let dk = NaN
        if (k === 0) dk = evalFRaw(taylorC)
        else if (k === 1) dk = evalD1Raw(taylorC)
        else if (k === 2) dk = evalD2Raw(taylorC)
        else {
          let suma = 0
          for (let j = 0; j <= k; j++) {
            const comb = factorial(k) / (factorial(j) * factorial(k - j))
            const signo = j % 2 === 0 ? 1 : -1
            const val = evalFRaw(taylorC + (k / 2 - j) * h)
            if (!Number.isFinite(val)) {
              suma = NaN
              break
            }
            suma += signo * comb * val
          }
          dk = suma / Math.pow(h, k)
        }
        coefs.push(Number.isFinite(dk) ? dk / factorial(k) : 0)
      }
    }

    const evalTaylor = (x) => {
      let suma = 0
      const dx = x - taylorC
      let pot = 1
      for (let k = 0; k < coefs.length; k++) {
        suma += coefs[k] * pot
        pot *= dx
      }
      if (!Number.isFinite(suma)) return NaN
      if (Math.abs(suma) > limiteVertical) {
        return suma > 0 ? limiteVertical : -limiteVertical
      }
      return suma
    }

    const terminos = []
    coefs.forEach((ak, k) => {
      if (Math.abs(ak) < 1e-7) return
      const signo = ak < 0 ? '-' : terminos.length > 0 ? '+' : ''
      const absA = formatearExacto(Math.abs(ak)).tex
      const cFmt = formatearExacto(Math.abs(taylorC)).tex
      const base =
        Math.abs(taylorC) < 1e-7
          ? 'x'
          : taylorC > 0
            ? `(x - ${cFmt})`
            : `(x + ${cFmt})`

      const coef = absA === '1' ? '' : absA
      if (k === 0) terminos.push(`${signo} ${absA}`)
      else if (k === 1) terminos.push(`${signo} ${coef}${base}`)
      else terminos.push(`${signo} ${coef}${base}^{${k}}`)
    })

    return {
      grado,
      evalTaylor,
      texPolinomio: terminos.length > 0 ? terminos.join(' ') : '0',
    }
  }, [activas.taylor, analisisExpr, analisisUnica, modoTramos, tramosConfig, analisisTramos, taylorC, taylorGrado, limiteVertical])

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
      raices.forEach((xr, i) => {
        lista.push({ id: `root-${i}`, x: xr, y: 0, color: '#22c55e' })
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
    raices,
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
  const y0Fmt = formatearExacto(y0ValRaw)
  const limAFmt = formatearExacto(limA, { preferirDecimal: true })
  const intAFmt = formatearExacto(intA, { preferirDecimal: true })
  const intBFmt = formatearExacto(intB, { preferirDecimal: true })

  const formatearRectaTex = (subindice, mVal, bVal) => {
    const mLimpia = Math.abs(mVal) < 1e-10 ? 0 : mVal
    const bLimpia = Math.abs(bVal) < 1e-10 ? 0 : bVal

    if (mLimpia === 0) {
      return `y_{\\text{${subindice}}} = ${formatearExacto(bLimpia).tex}`
    }

    const mTex =
      Math.abs(mLimpia - 1) < 1e-10
        ? 'x'
        : Math.abs(mLimpia + 1) < 1e-10
          ? '-x'
          : `${formatearExacto(mLimpia).tex}x`

    if (bLimpia === 0) {
      return `y_{\\text{${subindice}}} = ${mTex}`
    }

    const signoB = bLimpia > 0 ? '+' : '-'
    const absBTex = formatearExacto(Math.abs(bLimpia)).tex
    return `y_{\\text{${subindice}}} = ${mTex} ${signoB} ${absBTex}`
  }

  const ecuacionTangenteTex = useMemo(() => {
    if (!Number.isFinite(y0ValRaw) || !Number.isFinite(mTangenteRaw)) return ''
    const bVal = y0ValRaw - mTangenteRaw * x0
    return formatearRectaTex('tan', mTangenteRaw, bVal)
  }, [y0ValRaw, mTangenteRaw, x0])

  const ecuacionNormalTex = useMemo(() => {
    if (!Number.isFinite(y0ValRaw) || !Number.isFinite(mTangenteRaw)) return ''
    if (Math.abs(mTangenteRaw) < 1e-7) {
      return `x_{\\text{norm}} = ${x0Fmt.tex}`
    }
    const mNorm = -1 / mTangenteRaw
    const bNorm = y0ValRaw - mNorm * x0
    return formatearRectaTex('norm', mNorm, bNorm)
  }, [y0ValRaw, mTangenteRaw, x0, x0Fmt.tex])

  const renderTramosColoreados = (intervalos, color, prefix) => {
    const epsAsintota = Math.max((liveXMax - liveXMin) * 1e-4, 1e-4)
    const rupturasTodas = [...verticalesGrafico, ...cortesTramosActivos]
    const subTramos = []

    for (const [origA, origB] of intervalos) {
      let extA = origA
      let extB = origB

      if (Math.abs(origA - analXMin) < 1e-4 && liveXMin < analXMin) {
        const hayRupturaIzq = rupturasTodas.some((v) => v >= liveXMin && v <= analXMin)
        if (!hayRupturaIzq) extA = liveXMin
      }
      if (Math.abs(origB - analXMax) < 1e-4 && liveXMax > analXMax) {
        const hayRupturaDer = rupturasTodas.some((v) => v >= analXMax && v <= liveXMax)
        if (!hayRupturaDer) extB = liveXMax
      }

      const rupturasInternas = rupturasTodas
        .filter((v) => v > extA + 1e-5 && v < extB - 1e-5)
        .sort((p, q) => p - q)
      const cortes = [extA, ...rupturasInternas, extB]

      for (let k = 0; k < cortes.length - 1; k++) {
        let a = cortes[k]
        let b = cortes[k + 1]
        const aEsRuptura = rupturasTodas.some((v) => Math.abs(v - a) < 1e-3)
        const bEsRuptura = rupturasTodas.some((v) => Math.abs(v - b) < 1e-3)

        if (aEsRuptura) a += epsAsintota
        if (bEsRuptura) b -= epsAsintota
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
          <EditorEjes
            ejes={ejes}
            onChangeEjes={(nuevos) => {
              setEjes(nuevos)
              setVistaKey((k) => k + 1)
            }}
            onResetCamara={() => setVistaKey((k) => k + 1)}
          />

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
                <Plot.OfX
                  y={taylorDatos.evalTaylor}
                  color="#ec4899"
                  weight={2.2}
                  style="dashed"
                />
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
                  {renderTramosColoreados(monotoniaDatos.creciente, '#22c55e', 'crec')}
                  {renderTramosColoreados(monotoniaDatos.decreciente, '#f97316', 'decr')}
                </>
              )}

              {/* Concavidad y Convexidad */}
              {activas.concavidad && (!analisisExpr.error || modoTramos) && (
                <>
                  {renderTramosColoreados(concavidadDatos.haciaArriba, '#a855f7', 'conc-up')}
                  {renderTramosColoreados(concavidadDatos.haciaAbajo, '#f43f5e', 'conc-dn')}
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
                <Point key={p.id} x={p.x} y={p.y} color={p.color} />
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
                tex={`f\\left(${x0Fmt.tex}\\right) = ${y0Fmt.tex}`}
              />
              {gActiva && Number.isFinite(evalGRaw(x0)) && (
                <Formula
                  block
                  tex={`g\\left(${x0Fmt.tex}\\right) = ${formatearExacto(evalGRaw(x0)).tex}`}
                />
              )}
              <div style={{ fontSize: '14px', marginTop: '6px' }}>
                <strong>Ordenada al origen:</strong>{' '}
                {Number.isFinite(evalFRaw(0)) ? (
                  <Formula tex={`\\left(0,\\, ${formatearExacto(evalFRaw(0)).tex}\\right)`} />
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
                          <Formula tex={`x = ${rFmt.tex}`} />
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
                <div style={{ marginTop: '4px' }}>
                  {dominioImagenDatos.intervalosDominio.length > 0 ? (
                    <Formula
                      block
                      tex={`\\operatorname{Dom}(f) = ${dominioImagenDatos.intervalosDominio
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
                <div style={{ marginTop: '4px' }}>
                  {dominioImagenDatos.intervalosImagen.length > 0 ? (
                    <Formula
                      block
                      tex={`\\operatorname{Im}(f) = ${dominioImagenDatos.intervalosImagen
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
                      <Formula
                        tex={`T = ${formatearExacto(dominioImagenDatos.simetria.periodo).tex}`}
                      />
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
                tex={`\\lim_{x \\to ${limAFmt.tex}^-} f(x) = ${formatearResultadoLimite(infoLimite.limIzq)} \\qquad \\lim_{x \\to ${limAFmt.tex}^+} f(x) = ${formatearResultadoLimite(infoLimite.limDer)}`}
              />
              <Formula
                block
                tex={`\\lim_{x \\to ${limAFmt.tex}} f(x) = ${formatearResultadoLimite(infoLimite.bilateral)}`}
              />
              <div style={{ fontSize: '14px', marginTop: '6px' }}>
                <Formula
                  tex={`f\\left(${limAFmt.tex}\\right) = ${Number.isFinite(infoLimite.fa) ? formatearExacto(infoLimite.fa).tex : '\\text{Indefinido}'}`}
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
                    tex={asintotas.verticales
                      .map((v) => `x = ${formatearExacto(v).tex}`)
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
                      .map((h) => `y = ${formatearExacto(h.y).tex}\\; (x \\to ${h.lado})`)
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
                          `y = ${formatearExacto(o.m).tex}x ${o.b >= 0 ? '+' : '-'} ${formatearExacto(Math.abs(o.b)).tex}\\; (x \\to ${o.lado})`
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
                    tex={`f'\\left(${x0Fmt.tex}\\right) = ${formatearExacto(mTangenteRaw).tex}`}
                  />
                  <div style={{ color: '#22c55e' }}>
                    <Formula block tex={ecuacionTangenteTex} />
                  </div>
                  <div style={{ color: '#06b6d4' }}>
                    <Formula block tex={ecuacionNormalTex} />
                  </div>
                  <div style={{ fontSize: '14px', marginTop: '6px' }}>
                    <strong>Pendiente en </strong>
                    <Formula tex={`x_0 = ${x0Fmt.tex}`} />:{' '}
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
                  <Formula tex={`x_0 = ${x0Fmt.tex}`} />.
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
                <div style={{ marginTop: '4px' }}>
                  <Formula
                    block
                    tex={formatearIntervalosTex(
                      monotoniaDatos.creciente,
                      analXMin,
                      analXMax
                    )}
                  />
                </div>
              </div>

              <div style={{ fontSize: '14px', marginBottom: 0 }}>
                <strong style={{ color: '#f97316' }}>
                  ↘ Estrictamente decreciente (<Formula tex="f'(x) < 0" />):
                </strong>
                <div style={{ marginTop: '4px' }}>
                  <Formula
                    block
                    tex={formatearIntervalosTex(
                      monotoniaDatos.decreciente,
                      analXMin,
                      analXMax
                    )}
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
                <div style={{ marginTop: '4px' }}>
                  <Formula
                    block
                    tex={formatearIntervalosTex(
                      concavidadDatos.haciaArriba,
                      analXMin,
                      analXMax
                    )}
                  />
                </div>
              </div>

              <div style={{ fontSize: '14px', marginBottom: '10px' }}>
                <strong style={{ color: '#f43f5e' }}>
                  ⌢ Cóncava hacia abajo / Cóncava (<Formula tex="f''(x) < 0" />):
                </strong>
                <div style={{ marginTop: '4px' }}>
                  <Formula
                    block
                    tex={formatearIntervalosTex(
                      concavidadDatos.haciaAbajo,
                      analXMin,
                      analXMax
                    )}
                  />
                </div>
              </div>

              <div style={{ fontSize: '14px', marginBottom: 0 }}>
                <strong>Puntos de inflexión:</strong>{' '}
                {extremos.inflexiones.length > 0 ? (
                  <Formula
                    tex={extremos.inflexiones
                      .map(
                        ([x, y]) =>
                          `\\left(${formatearExacto(x).tex},\\, ${formatearExacto(y).tex}\\right)`
                      )
                      .join(',\\; ')}
                  />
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
                  <Formula
                    tex={extremos.maximos
                      .map(
                        ([x, y]) =>
                          `\\left(${formatearExacto(x).tex},\\, ${formatearExacto(y).tex}\\right)`
                      )
                      .join(',\\; ')}
                  />
                ) : (
                  'No tiene'
                )}
              </div>
              <div style={{ fontSize: '14px', marginBottom: '6px' }}>
                <strong style={{ color: '#38bdf8' }}>Mínimos locales:</strong>{' '}
                {extremos.minimos.length > 0 ? (
                  <Formula
                    tex={extremos.minimos
                      .map(
                        ([x, y]) =>
                          `\\left(${formatearExacto(x).tex},\\, ${formatearExacto(y).tex}\\right)`
                      )
                      .join(',\\; ')}
                  />
                ) : (
                  'No tiene'
                )}
              </div>
              <div style={{ fontSize: '14px', marginBottom: 0 }}>
                <strong style={{ color: '#f43f5e' }}>Puntos de inflexión:</strong>{' '}
                {extremos.inflexiones.length > 0 ? (
                  <Formula
                    tex={extremos.inflexiones
                      .map(
                        ([x, y]) =>
                          `\\left(${formatearExacto(x).tex},\\, ${formatearExacto(y).tex}\\right)`
                      )
                      .join(',\\; ')}
                  />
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
              />
              <SliderParametro
                simboloTex="b"
                descripcion="límite superior"
                value={intB}
                min={ejes.x.min}
                max={ejes.x.max}
                step={rangoSliderX.step}
                onChange={setIntB}
                color="#10b981"
              />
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
                    ? `\\int_{${intAFmt.tex}}^{${intBFmt.tex}} [f(x) - g(x)]\\,dx \\approx ${formatearExacto(datosIntegral.integralDiferencia).tex} \\qquad S_{${riemannNAjustado}} = ${formatearExacto(datosIntegral.sumaRiemann).tex}`
                    : `\\int_{${intAFmt.tex}}^{${intBFmt.tex}} f(x)\\,dx \\approx ${formatearExacto(datosIntegral.integralExacta).tex} \\qquad S_{${riemannNAjustado}} = ${formatearExacto(datosIntegral.sumaRiemann).tex}`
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
                    tex={`A = \\int_{${intAFmt.tex}}^{${intBFmt.tex}} |f(x)|\\,dx \\approx ${formatearExacto(datosIntegral.areaTotal).tex}`}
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
                      tex={`A_{f,g} = \\int_{${intAFmt.tex}}^{${intBFmt.tex}} |f(x) - g(x)|\\,dx \\approx ${formatearExacto(datosIntegral.areaEntreCurvas).tex}`}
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
                    tex={`L = \\int_{${intAFmt.tex}}^{${intBFmt.tex}} \\sqrt{1 + [f'(x)]^2}\\,dx \\approx ${formatearExacto(datosIntegral.longitudArco).tex}`}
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
                descripcion="grado"
                value={taylorDatos.grado}
                min={0}
                max={12}
                step={1}
                onChange={(v) => setTaylorGrado(Math.max(0, Math.min(20, Math.round(v))))}
                color="#ec4899"
              />
              <Formula
                block
                tex={`P_{${taylorDatos.grado}}(x) = ${taylorDatos.texPolinomio}`}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  )
}