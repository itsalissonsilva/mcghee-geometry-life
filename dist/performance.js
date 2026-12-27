// Each model maps a point to two functions whose larger values are favored.
// Raw measurements stay available alongside the dimensionless scores.
const PerformanceModel=(()=>{
  const {max,min,floor,round,sin,PI}=Math
  const clip=x=>max(0,min(1,x))
  const fixed=x=>Number(x.toFixed(2))
  const percent=x=>(100*x).toFixed(1)+'%'
  const plantLight=max(...plantSamples.light)
  const plantRange=max(...plantSamples.spores)
  function sample(grid,n,u,v){
    const x=clip(u)*(n-1), y=clip(v)*(n-1)
    const i=min(n-2,floor(x)), j=min(n-2,floor(y)), k=i+n*j
    const f=x-i, g=y-j
    return (1-g)*((1-f)*grid[k]+f*grid[k+1])+g*((1-f)*grid[k+n]+f*grid[k+n+1])
  }
  const models={
    plant:{
      intro:'When the forks spread apart, fewer stems shade one another. The capsules sit lower, so their spores travel a shorter distance in the wind.',
      tasks:['Light interception','Spore dispersal'],
      axes:[['Branch angle','5°','65°'],['Fork rotation','0°','90°']],
      start:[[.105,.215],[.795,.36]], weight:40,
      traits:(u,v)=>({angle:round(5+60*u),twist:round(90*v),prob:1}),
      describe:p=>p.angle+'° branch angle · '+p.twist+'° rotation',
      measure(u,v){
        const light=sample(plantSamples.light,plantSamples.n,u,v)
        const spores=sample(plantSamples.spores,plantSamples.n,u,v)
        return {a:light/plantLight,b:spores/plantRange,light,spores}
      },
      details:m=>'Exposed projection '+percent(m.light)+' · Mean H² '+m.spores.toFixed(2),
      title:'Light and dispersal',
      note:`<p>Each plant forks seven times, so all 128 capsules contribute equally. The two axes on the landscape vary the angle of each daughter stem and the rotation between successive forks.</p>
        <h3>Light interception</h3><p>At 19 positions along a solar arc in the plane of the first fork, we project the green stems onto a screen facing the sun. Overlapping shadows count once. Dividing the average projected area by the total stem surface gives the exposed fraction. A plant with all its branches in the plane of the sun’s path shades itself heavily.</p>
        <h3>Spore dispersal</h3><p>In <a href="https://www.nationalacademies.org/read/4910/chapter/11" target="_blank" rel="noopener">Karl Niklas’s wind model</a>, spores released twice as high can travel four times as far, assuming a constant settling speed and mean wind speed proportional to height. We average H² across the capsules, measuring release height H in main stem lengths.</p>
        <p>Each score is relative to the highest value among 961 simulated forms. We interpolate between neighboring forms. This version uses symmetric forks and leaves out bending loads and water loss.</p>`
    },
    bryo:{
      intro:'Filtration depends on how much food reaches the colony. Wide gaps let particles pass through, while crowded sheets slow the current.',
      tasks:['Food capture','Water flow'],
      axes:[['Branch angle','10°','90°'],['Helix rise','0.05','0.50']],
      start:[[.085,.16],[.925,.77]],weight:50,
      traits:(u,v,spacing)=>({lean:round(10+80*u),pitch:fixed(.05+.45*v),spacing}),
      describe:p=>p.lean+'° branch angle · '+p.pitch.toFixed(2)+' rise',
      measure(u,v,spacing=20){
        const s=sin((10+80*u)*PI/180)
        const pitch=72*(.05+.45*v)
        // Cone approximation in a fixed reference cylinder, with an
        // estimated circumferential branch interval of XMIN / 20.
        const diameter=18
        const area=diameter/(pitch*s)
        const density=PI*diameter*20*s/spacing
        const capture=(x,limit)=>x*x/(x*x+limit*limit)
        const flow=(x,limit)=>limit*limit/(x*x+limit*limit)
        return {area,density,a:capture(area,.5)*capture(density,25),b:flow(area,7)*flow(density,60)}
      },
      details:m=>'Area index '+m.area.toFixed(2)+' · Branch density '+m.density.toFixed(1),
      title:'Filtration efficiency',
      note:`<p>Each branch carries zooids that filter particles from the current. <a href="https://eps.rutgers.edu/images/Publications_PDFS/McGhee2015.full.pdf#page=3" target="_blank" rel="noopener">McGhee reports</a> that 207 colonies from 26 species fell between 0.5 and 7 for the surface area index and between 25 and 60 for the branch density index. He interprets the lower limits as insufficient food capture and the upper ones as excessive resistance to flow.</p>
        <p id="limits"></p><h3>Estimating the indices</h3><p>Following the <a href="https://journals.ku.edu/treatiseonline/article/view/4952" target="_blank" rel="noopener">cone approximation</a>, we compare forms in a reference cylinder of diameter and height D. A turn climbs p = 72 × ELEV and branches make an angle θ with the vertical. The area index is D / (p sin θ) and branch density is approximately πD sin θ / s.</p>
        <p>We use D = 18 model units and estimate the gap between branch centers as s = XMIN / 20. The fork threshold spans two gaps. The scale and spacing are approximations, so the indices can differ from the published examples.</p>
        <h3>From geometry to feeding</h3><p>For each index x, capture rises as x² / (x² + L²) and flow falls as U² / (x² + U²), where L and U are the reported lower and upper limits. We multiply the two capture factors and the two flow factors separately. These response curves illustrate the tradeoff. No water velocities or feeding rates were measured here.</p>`
    },
    shell:{
      intro:'A shell can gain more diameter in a single turn by expanding faster. The wider opening can also increase drag as the animal swims.',
      tasks:['Low drag','Diameter gain'],
      axes:[['Distance from axis','0.10','0.50'],['Whorl expansion','1.5','3.5']],
      start:[[.14,.16],[.91,.58]],weight:35,
      traits:(u,v)=>({d:fixed(.1+.4*u),w:fixed(1.5+2*v),t:0,rib:0}),
      describe:p=>'D '+p.d.toFixed(2)+' · W '+p.w.toFixed(2),
      measure(u,v){
        const w=1.5+2*v
        const drag=shellDrag(.1+.4*u,w)[1]
        return {drag,gain:w-1,a:.37/drag,b:(w-1)/2.5}
      },
      details:m=>'Drag coefficient '+m.drag.toFixed(3)+' · Diameter gain '+percent(m.gain),
      title:'Drag and expansion',
      note:`<p>These shells coil in one plane with a circular opening. The range of D and W is narrower here than on the form map so we can stay within the towing experiments.</p>
        <h3>Drag in water</h3><p><a href="https://palass.org/sites/default/files/media/publications/palaeontology/volume_19/vol19_part3_pp539-563.pdf#page=5" target="_blank" rel="noopener">Chamberlain’s table 1</a> gives drag coefficients for 34 circular models. We use the coefficients at the calculated resting orientation and interpolate linearly across triangles between observations. Dividing the lowest coefficient, 0.37, by local drag rewards a streamlined shell.</p>
        <h3>Diameter gain</h3><p>With W = 2, the opening doubles in diameter each turn. We divide the fractional gain W − 1 by the largest gain on this plot, 2.5. As <a href="https://doi.org/10.1186/s12918-015-0149-z" target="_blank" rel="noopener">Tendler, Mayo and Alon</a> explain, growth per unit time also depends on construction costs. This geometric comparison omits those costs and uses drag directly in place of a swimming efficiency index.</p>`
    }
  }

  // Interpolate a dense grid of scores and normals for fast pointer updates.
  // All population paths and mesh elevations use the same field.
  const n=121, last=n-1, cache=new Map()
  function terrain(family,weight,spacing){
    const model=models[family]
    const variant=family==='bryo'?spacing:0
    let raw=cache.get(family)
    if(!raw || raw.variant!==variant){
      raw={variant,a:new Float64Array(n*n),b:new Float64Array(n*n)}
      for(let i=0;i<n*n;i++){
        const p=model.measure((i%n)/last,floor(i/n)/last,spacing)
        raw.a[i]=Math.log(p.a)
        raw.b[i]=Math.log(p.b)
      }
      cache.set(family,raw)
    }
    const z=new Float64Array(n*n), du=new Float64Array(n*n), dv=new Float64Array(n*n)
    for(let i=0;i<z.length;i++)z[i]=Math.exp((1-weight)*raw.a[i]+weight*raw.b[i])
    for(let i=0;i<z.length;i++){
      const l=i%n===0?i:i-1, r=i%n===last?i:i+1
      const f=i<n?i:i-n, b=i>=last*n?i:i+n
      du[i]=(z[r]-z[l])*last/(r-l)
      dv[i]=(z[b]-z[f])*last*n/(b-f)
    }
    return (u,v,p)=>{
      p.z=sample(z,n,u,v)
      p.du=sample(du,n,u,v)
      p.dv=sample(dv,n,u,v)
      return p
    }
  }

  // Search neighboring forms within the plot, shrinking the mutation step
  // near an optimum. Accept only improvements, including at the boundaries.
  const offsets=Array.from({length:16},(_,i)=>[Math.cos(i*PI/8),Math.sin(i*PI/8)])
  function climb(u,v,height){
    const path=[height(u,v,{u,v})]
    let radius=.014
    for(let i=0;i<210 && radius>.0004;i++){
      const current=path.at(-1)
      let best=current
      for(const [dx,dy] of offsets){
        const u=clip(current.u+radius*dx), v=clip(current.v+radius*dy)
        const p=height(u,v,{u,v})
        if(p.z>best.z+1e-8)best=p
      }
      if(best===current) radius/=2
      else path.push(best)
    }
    return path
  }
  return {models,terrain,climb}
})()
