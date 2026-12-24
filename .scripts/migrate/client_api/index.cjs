// Use the same parser and resolver as the site, compiled into a temporary directory.
const {ApiShortLinkTransController} = require(process.argv[2] + '/index.js')
const {extractAnchorsFromParamField, generateSlug} = require(process.argv[2] + '/slug.js')
const {extractParamFieldsFromContent} = require(process.argv[2] + '/parser.js')
const fs = require('fs')
const path = require('path')

async function main() {
  const data = {}
  for (const lang of ['zh', 'en']) {
    const controller = new ApiShortLinkTransController(process.cwd())
    await controller.init('docuo.config.' + lang + '.json')
    for (const [id, instance] of controller.instanceDataMap) {
      const paths = [instance.instance.clientApiPath].flat()
        .filter(p => fs.existsSync(path.join(instance.instance.path, p)))
      instance.paths.forEach(({urlMap}, i) => {
        for (const [type, route] of Object.entries(urlMap)) {
          const file = path.join(instance.instance.path, paths[i], type + '.mdx')
          if (!fs.existsSync(file)) continue
          const text = fs.readFileSync(file, 'utf8')
          const symbols = []
          for (const [, name] of text.matchAll(/^##[ \t]+(.+)$/gm)) {
            symbols.push([name.trim(), '', [generateSlug(name.trim())]])
          }
          for (const field of extractParamFieldsFromContent(text)) {
            symbols.push([field.name, field.parent_name || '', extractAnchorsFromParamField(field)])
          }
          data[lang + route] = {file, symbols}
        }
      })
    }
  }
  process.stdout.write(JSON.stringify(data))
}
main().catch(e => {console.error(e); process.exitCode = 1})
