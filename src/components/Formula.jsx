import katex from 'katex'
import 'katex/dist/katex.min.css'

export default function Formula({ tex, block = false }) {
  const html = katex.renderToString(tex, {
    displayMode: block,
    throwOnError: false,
  })
  const Tag = block ? 'div' : 'span'
  return <Tag dangerouslySetInnerHTML={{ __html: html }} />
}