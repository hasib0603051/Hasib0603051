#!/bin/sh
# Rebuild index.html from src/
cd "$(dirname "$0")"
{ cat src/head.html; printf '<script>\n{\n'; sed "s#^if(typeof module!=='undefined')module.exports.*##" src/engine.js src/demo.js; cat src/ui.js; printf '\n}\n</script>\n</body></html>\n'; } > index.html
