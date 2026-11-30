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

function encontrarCeros(fn, xMin, xMax, muestras = 550) {
  const ceros = []
  const dx = (xMax - xMin) / muestras
  let prevX = xMin
  let prevY = fn(prevX)

  for (let i = 1; i <= muestras; i++) {
    const x = xMin + i * dx
    const y = fn(x)

    if (Number.isFinite(prevY) && Number.isFinite(y)) {
      if (Math.abs(y) < 1e-11) {
        if (!ceros.some((r) => Math.abs(r - x) < dx * 0.5)) {
          ceros.push(Math.abs(x) < 1e-12 ? 0 : x)
        }
      } else if (prevY * y < 0 && Math.abs(y - prevY) < 50) {
        const raiz = biseccion(fn, prevX, x)
        const val = fn(raiz)
        if (Number.isFinite(val) && Math.abs(val) < 1e-4) {
          const limpia = Math.abs(raiz) < 1e-12 ? 0 : raiz
          if (!ceros.some((r) => Math.abs(r - limpia) < dx * 0.5)) {
            ceros.push(limpia)
          }
        }
      }
    }
    prevX = x
    prevY = y
  }
  return ceros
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

  const muestras = 600
  const dx = (xMax - xMin) / muestras
  let prevX = xMin
  let prevInv = invFn(prevX)

  for (let i = 1; i <= muestras; i++) {
    const x = xMin + i * dx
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
        if (!verticales.some((v) => Math.abs(v - limpio) < dx)) {
          verticales.push(limpio)
        }
      }
    }
    prevX = x
    prevInv = inv
  }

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

function analizarDominioEImagen(fnRaw, xMin, xMax, verticales, horizontales) {
  const esRealValido = (x) => {
    const y = fnRaw(x)
    return Number.isFinite(y) && Math.abs(y) < 1e6
  }

  const muestras = 600
  const dx = (xMax - xMin) / muestras
  const fronteras = []

  let prevX = xMin
  let prevOk = esRealValido(prevX)

  for (let i = 1; i <= muestras; i++) {
    const x = xMin + i * dx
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

  const rupturas = [...fronteras, ...verticales]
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

    intervalosDominio.push({
      a,
      b,
      abiertoIzq,
      abiertoDer,
      infIzq: Math.abs(a - xMin) < 1e-4,
      infDer: Math.abs(b - xMax) < 1e-4,
    })
  }

  const subIntervalosY = []

  for (const dom of intervalosDominio) {
    const margenA = dom.abiertoIzq ? Math.min(0.03, (dom.b - dom.a) * 0.05) : 0
    const margenB = dom.abiertoDer ? Math.min(0.03, (dom.b - dom.a) * 0.05) : 0
    const start = dom.a + margenA
    const end = dom.b - margenB
    if (end <= start) continue

    const pasosSub = 220
    const h = (end - start) / pasosSub
    let yLo = Infinity
    let yHi = -Infinity
    const ys = []

    for (let k = 0; k <= pasosSub; k++) {
      const x = start + k * h
      const y = fnRaw(x)
      if (Number.isFinite(y) && Math.abs(y) < 1e5) {
        ys.push(y)
        if (y < yLo) yLo = y
        if (y > yHi) yHi = y
      }
    }

    if (ys.length < 2) continue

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

  return { intervalosDominio, excluidosX, intervalosImagen }
}

// ============================================================================
// SLIDER DE PARÁMETRO (SIN DESBORDES EN PANELES ESTRECHOS)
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

// Rastrea el viewport real en tiempo real (pan + zoom)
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
// CALCULADORA CIENTÍFICA (ESCRITURA DIRECTA + POTENCIAS ANIDADAS + BORRADO ATÓMICO)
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
  { raw: 'ln(', vis: 'ln(' },
  { raw: 'exp(', vis: 'exp(' },
  { raw: 'abs(', vis: 'abs(' },
  { raw: 'pi', vis: 'π' },
]

// Renderiza recursivamente fragmentos de la expresión (permite potencias múltiples/anidadas)
function renderizarSegmentoVisor(expr, inicio, fin, cursor) {
  const elementos = []
  let i = inicio

  const renderCursorSi = (pos) =>
    cursor === pos ? <span key={`cur-${pos}`} className="calc-cursor" /> : null

  while (i < fin) {
    // 1. Potencia `^` -> superíndice recursivo
    if (expr[i] === '^') {
      const inicioCaret = i
      i++ // saltar '^'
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
          // Consumir exponente (incluyendo signos iniciales o potencias encadenadas a^b^c)
          if (expr[supEnd] === '-' || expr[supEnd] === '+') {
            supEnd++
          }
          while (supEnd < fin && /[0-9a-zA-Zπ.^]/.test(expr[supEnd])) {
            if (expr[supEnd] === '^') {
              // Encadenar el resto del exponente recursivamente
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

    // 2. Funciones y constantes conocidas (sqrt(, sen(, pi, etc.)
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

    // 3. Carácter individual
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

function CalculadoraFuncion({ expr, onChangeExpr, estadoCompilacion }) {
  const [cursor, setCursor] = useState(expr.length)
  const [tecladoAbierto, setTecladoAbierto] = useState(true)
  const visorRef = useRef(null)

  const cursorSeguro = Math.max(0, Math.min(cursor, expr.length))

  // Sincroniza el cursor si la expresión cambia externamente (ej. clic en presets)
  useEffect(() => {
    setCursor((c) => Math.max(0, Math.min(c, expr.length)))
  }, [expr])

  const insertarEnCursor = useCallback(
    (texto, offset = 0) => {
      const pos = Math.max(0, Math.min(cursorSeguro, expr.length))
      const nueva = expr.slice(0, pos) + texto + expr.slice(pos)
      const siguientePos = Math.max(
        0,
        Math.min(pos + texto.length + offset, nueva.length)
      )
      onChangeExpr(nueva)
      setCursor(siguientePos)
    },
    [expr, cursorSeguro, onChangeExpr]
  )

  const insertarPotencia = useCallback(
    (expStr) => {
      const pos = Math.max(0, Math.min(cursorSeguro, expr.length))
      const antes = expr.slice(0, pos)
      // Evita `^^` inválido si el cursor ya está justo detrás de `^`
      if (antes.endsWith('^')) {
        if (expStr) {
          insertarEnCursor(expStr, 0)
        }
        return
      }
      // Si el visor está vacío o tras un operador/paréntesis, antepone `x` automáticamente
      const necesitaBase = pos === 0 || /[+\-*/(^]$/.test(antes)
      const prefijo = necesitaBase ? 'x^' : '^'
      insertarEnCursor(prefijo + expStr, 0)
    },
    [expr, cursorSeguro, insertarEnCursor]
  )

  // Borrado atómico: elimina tokens completos como `sqrt(`, `sen(`, `ln(`, `pi` sin dejar texto roto
  const borrarAtras = useCallback(() => {
    const pos = Math.max(0, Math.min(cursorSeguro, expr.length))
    if (pos === 0) return

    const antes = expr.slice(0, pos)
    const tokenAntes = FUNCIONES_VISOR.find((f) => antes.endsWith(f.raw))

    if (tokenAntes) {
      const inicioToken = pos - tokenAntes.raw.length
      // Si era `sqrt(|)` (paréntesis vacío), elimina también el `)` de cierre
      const tieneCierreVacio =
        tokenAntes.raw.endsWith('(') && expr[pos] === ')'
      const finBorrado = tieneCierreVacio ? pos + 1 : pos
      const nueva = expr.slice(0, inicioToken) + expr.slice(finBorrado)
      onChangeExpr(nueva)
      setCursor(inicioToken)
      return
    }

    // Si está dentro de un paréntesis vacío `(|)`, borra ambos paréntesis
    if (expr[pos - 1] === '(' && expr[pos] === ')') {
      const nueva = expr.slice(0, pos - 1) + expr.slice(pos + 1)
      onChangeExpr(nueva)
      setCursor(pos - 1)
      return
    }

    const nueva = expr.slice(0, pos - 1) + expr.slice(pos)
    onChangeExpr(nueva)
    setCursor(pos - 1)
  }, [expr, cursorSeguro, onChangeExpr])

  const borrarAdelante = useCallback(() => {
    const pos = Math.max(0, Math.min(cursorSeguro, expr.length))
    if (pos >= expr.length) return

    const despues = expr.slice(pos)
    const tokenDespues = FUNCIONES_VISOR.find((f) => despues.startsWith(f.raw))
    if (tokenDespues) {
      const finToken = pos + tokenDespues.raw.length
      const tieneCierreVacio =
        tokenDespues.raw.endsWith('(') && expr[finToken] === ')'
      const nueva =
        expr.slice(0, pos) + expr.slice(tieneCierreVacio ? finToken + 1 : finToken)
      onChangeExpr(nueva)
      return
    }

    const nueva = expr.slice(0, pos) + expr.slice(pos + 1)
    onChangeExpr(nueva)
  }, [expr, cursorSeguro, onChangeExpr])

  const moverIzquierda = useCallback(() => {
    const pos = Math.max(0, Math.min(cursorSeguro, expr.length))
    if (pos === 0) return
    const antes = expr.slice(0, pos)
    const tokenAntes = FUNCIONES_VISOR.find((f) => antes.endsWith(f.raw))
    setCursor(tokenAntes ? pos - tokenAntes.raw.length : pos - 1)
  }, [expr, cursorSeguro])

  const moverDerecha = useCallback(() => {
    const pos = Math.max(0, Math.min(cursorSeguro, expr.length))
    if (pos >= expr.length) return
    const despues = expr.slice(pos)
    const tokenDespues = FUNCIONES_VISOR.find((f) => despues.startsWith(f.raw))
    setCursor(tokenDespues ? pos + tokenDespues.raw.length : pos + 1)
  }, [expr, cursorSeguro])

  // Listener global de teclado: permite escribir f(x) directamente sin tener que tocar el recuadro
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
        setCursor(expr.length)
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
    expr.length,
    moverIzquierda,
    moverDerecha,
    borrarAtras,
    borrarAdelante,
    insertarEnCursor,
    insertarPotencia,
  ])

  const manejarTeclaBoton = (tecla, e) => {
    // Evita que el botón retenga el foco y bloquee teclas como Espacio/Enter
    e?.currentTarget?.blur()

    if (tecla.action === 'clear') {
      onChangeExpr('')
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

  const manejarClicVisor = (e) => {
    // Si había otro input enfocado (ej. un slider), lo desenfoca para que el teclado escriba aquí
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
    const target = e.target.closest('[data-pos]')
    if (!target) {
      setCursor(expr.length)
      return
    }
    const pos = Number(target.getAttribute('data-pos'))
    const rect = target.getBoundingClientRect()
    const mitad = rect.left + rect.width / 2
    const despues = expr.slice(pos)
    const token = FUNCIONES_VISOR.find((f) => despues.startsWith(f.raw))
    const salto = token ? token.raw.length : 1
    setCursor(e.clientX > mitad ? Math.min(expr.length, pos + salto) : pos)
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

  return (
    <div
      style={{
        maxWidth: '640px',
        margin: '12px auto 16px',
        borderRadius: '16px',
        border: '1px solid rgba(148, 163, 184, 0.38)',
        background: 'rgba(148, 163, 184, 0.05)',
        overflow: 'hidden',
      }}
    >
      <div
        ref={visorRef}
        role="textbox"
        aria-label="Pantalla de función f(x)"
        onClick={manejarClicVisor}
        style={{
          padding: '14px 16px',
          cursor: 'text',
          background: 'rgba(0, 0, 0, 0.22)',
          borderBottom: tecladoAbierto
            ? '1px solid rgba(148, 163, 184, 0.25)'
            : 'none',
          boxShadow: 'inset 0 0 0 1.5px rgba(56, 189, 248, 0.45)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '6px',
            fontSize: '11.5px',
            opacity: 0.85,
          }}
        >
          <span>
            {estadoCompilacion === 'incompleta' ? (
              <span style={{ color: '#fbbf24' }}>● Completando expresión...</span>
            ) : estadoCompilacion === 'vacia' ? (
              <span>Escribe directamente con tu teclado o los botones</span>
            ) : (
              <span style={{ color: '#22c55e' }}>● Listo para escribir (teclado activo)</span>
            )}
          </span>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setTecladoAbierto((v) => !v)
            }}
            style={{
              padding: '2px 9px',
              fontSize: '11.5px',
              borderColor: tecladoAbierto ? '#38bdf8' : undefined,
            }}
          >
            {tecladoAbierto ? 'Ocultar teclado' : '⌨ Teclado'}
          </button>
        </div>

        <div
          style={{
            minHeight: '42px',
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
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

          {cursorSeguro === 0 && <span className="calc-cursor" />}
          {renderizarSegmentoVisor(expr, 0, expr.length, cursorSeguro)}
          {expr.length === 0 && (
            <span style={{ opacity: 0.35, fontSize: '17px', fontStyle: 'italic' }}>
              0
            </span>
          )}
        </div>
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
  { nombre: 'Sinc', tex: '\\frac{\\operatorname{sen}(x)}{x}', expr: 'sen(x) / x' },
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

export default function Calculus1D() {
  const [expr, setExpr] = useEstadoPersistente('calc-expr', 'x^3 - 3*x')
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

  // Viewport en tiempo real (pan + zoom) para que toda la curva visible se analice sin cortes
  const [liveViewport, setLiveViewport] = useState([
    ejes.x.min,
    ejes.x.max,
    ejes.y.min,
    ejes.y.max,
  ])
  const [liveXMin, liveXMax, liveYMin, liveYMax] = liveViewport

  const ultimaValidaRef = useRef(null)
  const [puntoSeleccionadoId, setPuntoSeleccionadoId] = useState(null)
  const boundsRef = useRef({
    x: [ejes.x.min, ejes.x.max],
    y: [ejes.y.min, ejes.y.max],
  })

  // Controles de herramientas
  const [x0, setX0] = useState(1)
  const [limA, setLimA] = useState(2)
  const [limDelta, setLimDelta] = useState(0.6)
  const [verAsintotasGrafico, setVerAsintotasGrafico] = useState(true)
  const [verF1, setVerF1] = useState(false)
  const [verF2, setVerF2] = useState(false)
  const [intA, setIntA] = useState(-1)
  const [intB, setIntB] = useState(2)
  const [riemannN, setRiemannN] = useState(24)
  const [riemannTipo, setRiemannTipo] = useState('medio')
  const [taylorC, setTaylorC] = useState(0)
  const [taylorGrado, setTaylorGrado] = useState(3)

  const toggleHerramienta = (id) => {
    setActivas((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const { analisisExpr, estadoCompilacion } = useMemo(() => {
    const limpia = normalizarExpresion(expr.trim())
    if (!limpia) {
      return {
        analisisExpr: ultimaValidaRef.current ?? { error: true },
        estadoCompilacion: 'vacia',
      }
    }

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
        // Fallback numérico automático
      }

      const resultado = {
        error: false,
        comp,
        compD1,
        texD1,
        compD2,
        texD2,
      }
      ultimaValidaRef.current = resultado
      return { analisisExpr: resultado, estadoCompilacion: 'valida' }
    } catch {
      return {
        analisisExpr: ultimaValidaRef.current ?? { error: true },
        estadoCompilacion: 'incompleta',
      }
    }
  }, [expr])

  // Límite vertical dinámico ligado al zoom real actual (evita que la curva desaparezca al alejar)
  const liveYSpan = Math.max(10, liveYMax - liveYMin)
  const limiteVertical = liveYSpan * 12

  const evalF = (x) => {
    if (analisisExpr.error) return NaN
    try {
      const res = analisisExpr.comp.evaluate({ x })
      if (typeof res !== 'number') return NaN
      if (!Number.isFinite(res) || Math.abs(res) > limiteVertical) return NaN
      return res
    } catch {
      return NaN
    }
  }

  const evalFRaw = (x) => {
    if (analisisExpr.error) return NaN
    try {
      const res = analisisExpr.comp.evaluate({ x })
      return typeof res === 'number' ? res : NaN
    } catch {
      return NaN
    }
  }

  const evalD1 = (x) => {
    if (analisisExpr.error) return NaN
    if (analisisExpr.compD1) {
      try {
        const res = analisisExpr.compD1.evaluate({ x })
        if (typeof res !== 'number') return NaN
        return Number.isFinite(res) && Math.abs(res) <= limiteVertical ? res : NaN
      } catch {
        return NaN
      }
    }
    const h = 1e-6
    const y = (evalFRaw(x + h) - evalFRaw(x - h)) / (2 * h)
    return Number.isFinite(y) && Math.abs(y) <= limiteVertical ? y : NaN
  }

  const evalD2 = (x) => {
    if (analisisExpr.error) return NaN
    if (analisisExpr.compD2) {
      try {
        const res = analisisExpr.compD2.evaluate({ x })
        if (typeof res !== 'number') return NaN
        return Number.isFinite(res) && Math.abs(res) <= limiteVertical ? res : NaN
      } catch {
        return NaN
      }
    }
    const h = 1e-5
    const y = (evalFRaw(x + h) - 2 * evalFRaw(x) + evalFRaw(x - h)) / (h * h)
    return Number.isFinite(y) && Math.abs(y) <= limiteVertical ? y : NaN
  }

  // Detecta polos verticales siempre en la ventana visible para que Plot.OfX jamás una +∞ con -∞
  const asintotas = useMemo(() => {
    if (analisisExpr.error) {
      return { verticales: [], horizontales: [], oblicuas: [] }
    }
    return detectarAsintotas(evalFRaw, liveXMin, liveXMax)
  }, [analisisExpr, liveXMin, liveXMax])

  // Sub-intervalos continuos separados por las asíntotas verticales (elimina líneas azules verticales falsas)
  const ramasContinuas = useMemo(() => {
    const polos = asintotas.verticales
      .filter((v) => v > liveXMin && v < liveXMax)
      .sort((a, b) => a - b)

    if (polos.length === 0) {
      return [[liveXMin, liveXMax]]
    }

    const eps = Math.max((liveXMax - liveXMin) * 1e-4, 1e-5)
    const cortes = [liveXMin, ...polos, liveXMax]
    const ramas = []

    for (let i = 0; i < cortes.length - 1; i++) {
      const a = i === 0 ? cortes[i] : cortes[i] + eps
      const b = i === cortes.length - 2 ? cortes[i + 1] : cortes[i + 1] - eps
      if (b > a) ramas.push([a, b])
    }
    return ramas
  }, [asintotas.verticales, liveXMin, liveXMax])

  const raices = useMemo(() => {
    if (!activas.punto || analisisExpr.error) return []
    return encontrarCeros(evalFRaw, liveXMin, liveXMax, 550)
  }, [activas.punto, analisisExpr, liveXMin, liveXMax])

  const infoLimite = useMemo(() => {
    if (!activas.limites || analisisExpr.error) return null
    return analizarLimite(evalFRaw, limA)
  }, [activas.limites, analisisExpr, limA])

  const extremos = useMemo(() => {
    const necesita = activas.extremos || activas.monotonia || activas.concavidad
    if (!necesita || analisisExpr.error) {
      return { maximos: [], minimos: [], inflexiones: [], criticos: [] }
    }
    const criticos = encontrarCeros(evalD1, liveXMin, liveXMax, 550)
    const maximos = []
    const minimos = []

    for (const xc of criticos) {
      const yc = evalFRaw(xc)
      const d2 = evalD2(xc)
      if (!Number.isFinite(yc) || !Number.isFinite(d2)) continue
      if (d2 < -1e-4) maximos.push([xc, yc])
      else if (d2 > 1e-4) minimos.push([xc, yc])
    }

    const candInf = encontrarCeros(evalD2, liveXMin, liveXMax, 550)
    const inflexiones = []
    const h = (liveXMax - liveXMin) * 1e-3
    for (const xi of candInf) {
      const yi = evalFRaw(xi)
      const izq = evalD2(xi - h)
      const der = evalD2(xi + h)
      if (Number.isFinite(yi) && Number.isFinite(izq) && Number.isFinite(der) && izq * der < 0) {
        inflexiones.push([xi, yi])
      }
    }

    return { maximos, minimos, inflexiones, criticos }
  }, [
    activas.extremos,
    activas.monotonia,
    activas.concavidad,
    analisisExpr,
    liveXMin,
    liveXMax,
  ])

  const dominioImagenDatos = useMemo(() => {
    if (!activas.dominioImagen || analisisExpr.error) return null
    return analizarDominioEImagen(
      evalFRaw,
      liveXMin,
      liveXMax,
      asintotas.verticales,
      asintotas.horizontales
    )
  }, [
    activas.dominioImagen,
    analisisExpr,
    liveXMin,
    liveXMax,
    asintotas,
  ])

  const monotoniaDatos = useMemo(() => {
    if (!activas.monotonia || analisisExpr.error) {
      return { creciente: [], decreciente: [] }
    }
    const cortes = [
      liveXMin,
      ...extremos.criticos,
      ...asintotas.verticales,
      liveXMax,
    ]
      .filter((x) => x >= liveXMin && x <= liveXMax)
      .sort((a, b) => a - b)

    const unicos = cortes.filter(
      (x, idx) => idx === 0 || Math.abs(x - cortes[idx - 1]) > 1e-4
    )

    const creciente = []
    const decreciente = []

    for (let i = 0; i < unicos.length - 1; i++) {
      const a = unicos[i]
      const b = unicos[i + 1]
      const mid = (a + b) / 2
      const yMid = evalFRaw(mid)
      const d1Mid = evalD1(mid)
      if (!Number.isFinite(yMid) || !Number.isFinite(d1Mid)) continue

      if (d1Mid > 1e-5) {
        if (
          creciente.length > 0 &&
          Math.abs(creciente[creciente.length - 1][1] - a) < 1e-4 &&
          !asintotas.verticales.some((v) => Math.abs(v - a) < 1e-3)
        ) {
          creciente[creciente.length - 1][1] = b
        } else {
          creciente.push([a, b])
        }
      } else if (d1Mid < -1e-5) {
        if (
          decreciente.length > 0 &&
          Math.abs(decreciente[decreciente.length - 1][1] - a) < 1e-4 &&
          !asintotas.verticales.some((v) => Math.abs(v - a) < 1e-3)
        ) {
          decreciente[decreciente.length - 1][1] = b
        } else {
          decreciente.push([a, b])
        }
      }
    }

    return { creciente, decreciente }
  }, [activas.monotonia, analisisExpr, extremos, asintotas, liveXMin, liveXMax])

  const concavidadDatos = useMemo(() => {
    if (!activas.concavidad || analisisExpr.error) {
      return { haciaArriba: [], haciaAbajo: [] }
    }
    const cortes = [
      liveXMin,
      ...extremos.inflexiones.map(([x]) => x),
      ...asintotas.verticales,
      liveXMax,
    ]
      .filter((x) => x >= liveXMin && x <= liveXMax)
      .sort((a, b) => a - b)

    const unicos = cortes.filter(
      (x, idx) => idx === 0 || Math.abs(x - cortes[idx - 1]) > 1e-4
    )

    const haciaArriba = []
    const haciaAbajo = []

    for (let i = 0; i < unicos.length - 1; i++) {
      const a = unicos[i]
      const b = unicos[i + 1]
      const mid = (a + b) / 2
      const yMid = evalFRaw(mid)
      const d2Mid = evalD2(mid)
      if (!Number.isFinite(yMid) || !Number.isFinite(d2Mid)) continue

      if (d2Mid > 1e-5) {
        if (
          haciaArriba.length > 0 &&
          Math.abs(haciaArriba[haciaArriba.length - 1][1] - a) < 1e-4 &&
          !asintotas.verticales.some((v) => Math.abs(v - a) < 1e-3)
        ) {
          haciaArriba[haciaArriba.length - 1][1] = b
        } else {
          haciaArriba.push([a, b])
        }
      } else if (d2Mid < -1e-5) {
        if (
          haciaAbajo.length > 0 &&
          Math.abs(haciaAbajo[haciaAbajo.length - 1][1] - a) < 1e-4 &&
          !asintotas.verticales.some((v) => Math.abs(v - a) < 1e-3)
        ) {
          haciaAbajo[haciaAbajo.length - 1][1] = b
        } else {
          haciaAbajo.push([a, b])
        }
      }
    }

    return { haciaArriba, haciaAbajo }
  }, [activas.concavidad, analisisExpr, extremos, asintotas, liveXMin, liveXMax])

  // Límite máximo dinámico de rectángulos para que S_n converja al valor exacto
  const maxRiemannN = useMemo(() => {
    const span = Math.max(1, Math.abs(intB - intA))
    return Math.max(600, Math.min(1500, Math.ceil(span * 60)))
  }, [intA, intB])

  const riemannNAjustado = Math.min(riemannN, maxRiemannN)

  // Integrales y rectángulos nativos (<Polygon>) para que se dibujen siempre en coordenadas del plano
  const datosIntegral = useMemo(() => {
    if (!activas.integrales || analisisExpr.error) return null
    const a = Math.min(intA, intB)
    const b = Math.max(intA, intB)
    const signo = intA <= intB ? 1 : -1

    if (Math.abs(b - a) < 1e-9) {
      return { rectangsVisuales: [], sumaRiemann: 0, integralExacta: 0, areaTotal: 0 }
    }

    const N = riemannNAjustado
    const dx = (b - a) / N
    let sumaRiemann = 0

    for (let i = 0; i < N; i++) {
      const xL = a + i * dx
      const xR = xL + dx
      const xMuestra =
        riemannTipo === 'izq' ? xL : riemannTipo === 'der' ? xR : (xL + xR) / 2
      const h = evalFRaw(xMuestra)
      if (Number.isFinite(h) && Math.abs(h) < limiteVertical) {
        sumaRiemann += h * dx
      }
    }

    // Dibuja hasta 320 polígonos nativos en el plano (suficiente para cubrir todo el área sin lag)
    const nVisual = Math.min(N, 320)
    const dxVis = (b - a) / nVisual
    const rectangsVisuales = []
    for (let i = 0; i < nVisual; i++) {
      const xL = a + i * dxVis
      const xR = xL + dxVis
      const xMuestra =
        riemannTipo === 'izq' ? xL : riemannTipo === 'der' ? xR : (xL + xR) / 2
      const h = evalFRaw(xMuestra)
      if (Number.isFinite(h) && Math.abs(h) < limiteVertical) {
        rectangsVisuales.push({ xL, xR, h })
      }
    }

    const M = 600
    const hs = (b - a) / M
    let simp = 0
    let area = 0
    for (let i = 0; i <= M; i++) {
      const x = a + i * hs
      const y = evalFRaw(x)
      const peso = i === 0 || i === M ? 1 : i % 2 === 1 ? 4 : 2
      if (Number.isFinite(y) && Math.abs(y) < limiteVertical) {
        simp += peso * y
        area += peso * Math.abs(y)
      }
    }

    return {
      rectangsVisuales,
      sumaRiemann: signo * sumaRiemann,
      integralExacta: signo * ((hs / 3) * simp),
      areaTotal: (hs / 3) * area,
    }
  }, [
    activas.integrales,
    analisisExpr,
    intA,
    intB,
    riemannNAjustado,
    riemannTipo,
    limiteVertical,
  ])

  // Taylor hasta grado 20 usando integral de Cauchy en el plano complejo (precisión ~1e-14 incluso en grado 15+)
  const taylorDatos = useMemo(() => {
    if (!activas.taylor || analisisExpr.error) return null
    const grado = Math.max(0, Math.min(20, Math.round(taylorGrado)))
    const coefs = []

    let usoComplejo = true
    const M = 64
    const r = 0.5
    const muestrasComplejas = []

    try {
      for (let j = 0; j < M; j++) {
        const theta = (2 * Math.PI * j) / M
        const z = complex(taylorC + r * Math.cos(theta), r * Math.sin(theta))
        const fz = analisisExpr.comp.evaluate({ x: z })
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
        else if (k === 1) dk = evalD1(taylorC)
        else if (k === 2) dk = evalD2(taylorC)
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
      return Math.abs(suma) <= limiteVertical ? suma : NaN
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

      if (k === 0) terminos.push(`${signo} ${absA}`)
      else if (k === 1) terminos.push(`${signo} ${absA}${base}`)
      else terminos.push(`${signo} ${absA}${base}^{${k}}`)
    })

    return {
      grado,
      evalTaylor,
      texPolinomio: terminos.length > 0 ? terminos.join(' ') : '0',
    }
  }, [activas.taylor, analisisExpr, taylorC, taylorGrado, limiteVertical])

  const rangoSliderX = useMemo(() => {
    const maxAbs = Math.max(10, Math.abs(ejes.x.min), Math.abs(ejes.x.max))
    return calcularRangoCoherente(maxAbs)
  }, [ejes.x])

  const y0 = evalF(x0)
  const mTangente = evalD1(x0)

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
    if (activas.derivadas && Number.isFinite(y0) && Number.isFinite(mTangente)) {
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
    x0,
    y0,
    mTangente,
    limA,
    limDelta,
    extremos,
    taylorC,
    analisisExpr,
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
  const y0ValRaw = evalFRaw(x0)
  const y0Fmt = formatearExacto(y0ValRaw)
  const limAFmt = formatearExacto(limA, { preferirDecimal: true })
  const intAFmt = formatearExacto(intA, { preferirDecimal: true })
  const intBFmt = formatearExacto(intB, { preferirDecimal: true })

  // Ecuación de la recta tangente en forma explícita y = mx + b
  const ecuacionTangenteTex = useMemo(() => {
    if (!Number.isFinite(y0ValRaw) || !Number.isFinite(mTangente)) return ''
    const mLimpia = Math.abs(mTangente) < 1e-10 ? 0 : mTangente
    const bVal = y0ValRaw - mLimpia * x0
    const bLimpia = Math.abs(bVal) < 1e-10 ? 0 : bVal

    if (mLimpia === 0) {
      return `y_{\\text{tan}} = ${formatearExacto(bLimpia).tex}`
    }

    const mTex =
      Math.abs(mLimpia - 1) < 1e-10
        ? 'x'
        : Math.abs(mLimpia + 1) < 1e-10
          ? '-x'
          : `${formatearExacto(mLimpia).tex}x`

    if (bLimpia === 0) {
      return `y_{\\text{tan}} = ${mTex}`
    }

    const signoB = bLimpia > 0 ? '+' : '-'
    const absBTex = formatearExacto(Math.abs(bLimpia)).tex
    return `y_{\\text{tan}} = ${mTex} ${signoB} ${absBTex}`
  }, [y0ValRaw, mTangente, x0])

  // Renderiza tramos coloreados (Monotonía / Concavidad) sin huecos azules en los extremos
  const renderTramosColoreados = (intervalos, color, prefix) => {
    const pad = Math.max((liveXMax - liveXMin) * 0.004, 1e-4)
    return intervalos.map(([a, b], i) => {
      const aPolos = asintotas.verticales.some((v) => Math.abs(v - a) < 1e-3)
      const bPolos = asintotas.verticales.some((v) => Math.abs(v - b) < 1e-3)
      const ya = !aPolos ? evalF(a) : NaN
      const yb = !bPolos ? evalF(b) : NaN
      const yaPad = !aPolos ? evalF(Math.min(b, a + pad)) : NaN
      const ybPad = !bPolos ? evalF(Math.max(a, b - pad)) : NaN

      return (
        <g key={`${prefix}-${i}`}>
          <Plot.OfX
            y={(x) => (x >= a - pad && x <= b + pad ? evalF(x) : NaN)}
            color={color}
            weight={4.4}
          />
          {Number.isFinite(ya) && Number.isFinite(yaPad) && (
            <Line.Segment
              point1={[a, ya]}
              point2={[Math.min(b, a + pad), yaPad]}
              color={color}
              weight={4.4}
            />
          )}
          {Number.isFinite(yb) && Number.isFinite(ybPad) && (
            <Line.Segment
              point1={[Math.max(a, b - pad), ybPad]}
              point2={[b, yb]}
              color={color}
              weight={4.4}
            />
          )}
        </g>
      )
    })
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
              setExpr(ej.expr)
              setPuntoSeleccionadoId(null)
            }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <span>{ej.nombre}:</span>
            <Formula tex={ej.tex} />
          </button>
        ))}
      </div>

      {/* Calculadora física con escritura directa, potencias múltiples y borrado atómico */}
      <CalculadoraFuncion
        expr={expr}
        onChangeExpr={(nueva) => {
          setExpr(nueva)
          setPuntoSeleccionadoId(null)
        }}
        estadoCompilacion={estadoCompilacion}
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
            flex: '1 1 540px',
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

          <GraficoErrorBoundary resetKey={expr}>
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

              {/* Rectángulos de Riemann nativos en coordenadas del plano */}
              {activas.integrales &&
                datosIntegral?.rectangsVisuales.map((r, i) => (
                  <Polygon
                    key={`riem-${i}`}
                    points={[
                      [r.xL, 0],
                      [r.xR, 0],
                      [r.xR, r.h],
                      [r.xL, r.h],
                    ]}
                    color={r.h >= 0 ? '#10b981' : '#ef4444'}
                    fillOpacity={0.32}
                    weight={datosIntegral.rectangsVisuales.length > 160 ? 0.5 : 1.2}
                  />
                ))}

              {/* Visualización de Dominio (eje X) e Imagen (eje Y) */}
              {activas.dominioImagen && dominioImagenDatos && (
                <>
                  {dominioImagenDatos.intervalosDominio.map((seg, i) => (
                    <Line.Segment
                      key={`dom-seg-${i}`}
                      point1={[seg.a, 0]}
                      point2={[seg.b, 0]}
                      color="#06b6d4"
                      weight={6}
                      opacity={0.85}
                    />
                  ))}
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

              {/* Asíntotas punteadas en color distinto al de la función (solo si están activadas) */}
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
              {activas.derivadas && verF1 && !analisisExpr.error && (
                <Plot.OfX y={evalD1} color="#f97316" weight={1.8} opacity={0.85} />
              )}
              {activas.derivadas && verF2 && !analisisExpr.error && (
                <Plot.OfX y={evalD2} color="#a855f7" weight={1.6} opacity={0.8} />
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

              {/* Función principal y = f(x) dividida por ramas continuas (sin líneas verticales falsas en polos) */}
              {!analisisExpr.error &&
                ramasContinuas.map(([a, b], idx) => (
                  <Plot.OfX
                    key={`rama-${idx}`}
                    y={(x) => (x >= a && x <= b ? evalF(x) : NaN)}
                    color="#38bdf8"
                    weight={2.8}
                  />
                ))}

              {/* Resaltado completo sin huecos de Crecimiento / Decrecimiento */}
              {activas.monotonia && !analisisExpr.error && (
                <>
                  {renderTramosColoreados(monotoniaDatos.creciente, '#22c55e', 'crec')}
                  {renderTramosColoreados(monotoniaDatos.decreciente, '#f97316', 'decr')}
                </>
              )}

              {/* Resaltado completo sin huecos de Concavidad y Convexidad */}
              {activas.concavidad && !analisisExpr.error && (
                <>
                  {renderTramosColoreados(concavidadDatos.haciaArriba, '#a855f7', 'conc-up')}
                  {renderTramosColoreados(concavidadDatos.haciaAbajo, '#f43f5e', 'conc-dn')}
                </>
              )}

              {/* Recta tangente */}
              {activas.derivadas && Number.isFinite(y0) && Number.isFinite(mTangente) && (
                <Line.ThroughPoints
                  point1={[x0, y0]}
                  point2={[x0 + 1, y0 + mTangente]}
                  color="#22c55e"
                  weight={2}
                />
              )}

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

              {/* Etiqueta exacta flotante al presionar un punto */}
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
            flex: '1 1 380px',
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

          {/* 1. Punto y Raíces */}
          {activas.punto && (
            <div style={estiloTarjetaPanel('#22c55e')}>
              <h3 style={{ marginTop: 0, color: '#22c55e' }}>
                Evaluación puntual y raíces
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
              <div style={{ fontSize: '14px', marginTop: '6px' }}>
                <strong>Ordenada al origen:</strong>{' '}
                {Number.isFinite(evalFRaw(0)) ? (
                  <Formula tex={`\\left(0,\\, ${formatearExacto(evalFRaw(0)).tex}\\right)`} />
                ) : (
                  <Formula tex="\nexists" />
                )}
              </div>
              <div style={{ fontSize: '14px', marginTop: '8px' }}>
                <strong>Raíces visibles (clic para resaltar):</strong>{' '}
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
                  'Ninguna en el rango visible'
                )}
              </div>
            </div>
          )}

          {/* 2. Dominio e Imagen */}
          {activas.dominioImagen && dominioImagenDatos && (
            <div style={estiloTarjetaPanel('#06b6d4')}>
              <h3 style={{ marginTop: 0, color: '#06b6d4' }}>
                Dominio e Imagen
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

              <div style={{ fontSize: '14px', marginBottom: '8px' }}>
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

              <p style={{ fontSize: '12.5px', opacity: 0.8, marginBottom: 0 }}>
                En el plano, la barra <span style={{ color: '#06b6d4' }}>cian</span> sobre
                el eje X muestra el dominio y la barra{' '}
                <span style={{ color: '#f59e0b' }}>ámbar</span> sobre el eje Y muestra la
                imagen (los círculos huecos indican extremos abiertos o exclusiones).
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

          {/* 4. Asíntotas (con opción para mostrar/ocultar líneas punteadas en el gráfico) */}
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
                  'No se detectaron en el rango visible'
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

          {/* 5. Derivadas y Recta Tangente (y_tan = mx + b) */}
          {activas.derivadas && (
            <div style={estiloTarjetaPanel('#38bdf8')}>
              <h3 style={{ marginTop: 0, color: '#38bdf8' }}>
                Derivadas y recta tangente
              </h3>
              {analisisExpr.texD1 && (
                <Formula block tex={`f'(x) = ${analisisExpr.texD1}`} />
              )}
              {analisisExpr.texD2 && (
                <Formula block tex={`f''(x) = ${analisisExpr.texD2}`} />
              )}

              <div
                style={{
                  display: 'flex',
                  gap: '16px',
                  margin: '10px 0 12px',
                  fontSize: '14px',
                }}
              >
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
                descripcion="tangencia"
                value={x0}
                min={ejes.x.min}
                max={ejes.x.max}
                step={rangoSliderX.step}
                onChange={setX0}
                color="#22c55e"
              />

              {Number.isFinite(y0) && Number.isFinite(mTangente) && (
                <>
                  <Formula
                    block
                    tex={`f'\\left(${x0Fmt.tex}\\right) = ${formatearExacto(mTangente).tex}`}
                  />
                  <Formula block tex={ecuacionTangenteTex} />
                  <div style={{ fontSize: '14px', marginTop: '6px' }}>
                    <strong>Pendiente en </strong>
                    <Formula tex={`x_0 = ${x0Fmt.tex}`} />:{' '}
                    {Math.abs(mTangente) < 1e-4 ? (
                      <span>
                        Punto estacionario (<Formula tex="f'(x_0) = 0" />)
                      </span>
                    ) : mTangente > 0 ? (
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
                      liveXMin,
                      liveXMax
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
                      liveXMin,
                      liveXMax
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
                      liveXMin,
                      liveXMax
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
                      liveXMin,
                      liveXMax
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
                  'Ninguno en el rango visible'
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
                  'Ninguno en el rango visible'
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
                  'Ninguno en el rango visible'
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
                  'Ninguno en el rango visible'
                )}
              </div>
            </div>
          )}

          {/* 9. Integrales y Sumas de Riemann */}
          {activas.integrales && datosIntegral && (
            <div style={estiloTarjetaPanel('#10b981')}>
              <h3 style={{ marginTop: 0, color: '#10b981' }}>
                Integral definida y Sumas de Riemann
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
                max={maxRiemannN}
                step={1}
                onChange={(v) => setRiemannN(Math.max(1, Math.round(v)))}
                color="#38bdf8"
              />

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
                tex={`\\int_{${intAFmt.tex}}^{${intBFmt.tex}} f(x)\\,dx \\approx ${formatearExacto(datosIntegral.integralExacta).tex} \\qquad S_{${riemannNAjustado}} = ${formatearExacto(datosIntegral.sumaRiemann).tex}`}
              />

              <div
                style={{
                  marginTop: '12px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  border: '1px solid #10b981',
                  background: 'rgba(16, 185, 129, 0.12)',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: '12px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: '#10b981',
                    fontWeight: 'bold',
                    marginBottom: '4px',
                  }}
                >
                  Área geométrica total
                </div>
                <div style={{ fontSize: '1.3em' }}>
                  <Formula
                    block
                    tex={`A = \\int_{${intAFmt.tex}}^{${intBFmt.tex}} |f(x)|\\,dx \\approx ${formatearExacto(datosIntegral.areaTotal).tex}`}
                  />
                </div>
              </div>
            </div>
          )}

          {/* 10. Polinomio de Taylor (admite grados altos hasta n = 20) */}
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