import katex from 'katex'
import 'katex/dist/katex.min.css'

export default function Formula({ tex, block = false }) {
  const html = katex.renderToString(tex, {
    throwOnError: false,
    displayMode: block,
  })

  if (block) {
    return (
      <div
        style={{
          maxWidth: '100%',
          overflowX: 'auto',
          overflowY: 'hidden',
          padding: '2px 0',
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    )
  }

  return <span dangerouslySetInnerHTML={{ __html: html }} />
}