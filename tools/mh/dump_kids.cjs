// Writes the kids' bodies and joints (as the game builds them) to a file for tools/mh/build_clothes.py.
// Run with the game open on a port:  npm start &  node tools/mh/dump_kids.cjs kids.json [port]   (needs Playwright)
const {chromium}=require('playwright');const fs=require('fs');
const base = `http://localhost:${process.argv[3] || 5181}/`;
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage();p.on('pageerror',e=>console.log(e.message));await p.goto(base + 'style.css');
await p.setContent(`<base href="${base}">`);
await p.route('**/models/clothes/**', (r) => r.abort()); // the plain bodies, before the fitted clothes go on
const r=await p.evaluate(async()=>{const T=await import('/vendor/three.module.min.js');const K=await import('/js/kids.js');const C=await import('/js/shared/cast.js');await K.loadKids('/models/chars/');
return C.CAST.map((c,i)=>{const k=new K.Kid(i),g=k.mesh.geometry,s=k.mesh.skeleton;const j={};s.bones.forEach((b,n)=>{const m=new T.Matrix4().multiplyMatrices(s.boneInverses[n],k.mesh.bindMatrix).invert();j[b.name]=[n,m.elements[12],m.elements[13],m.elements[14]]});
const A=n=>Array.from(g.attributes[n].array);return{name:c.name,base:c.base,j,pos:A('position'),nor:A('normal'),si:A('skinIndex'),sw:A('skinWeight'),pat:A('aPat'),idx:Array.from(g.index.array),scale:k.scale}})});
fs.writeFileSync(process.argv[2] || 'kids.json',JSON.stringify(r));await b.close();})();
