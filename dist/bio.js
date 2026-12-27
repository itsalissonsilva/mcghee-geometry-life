// The map and the landscape use the same coordinate pair for each family.
// The third parameter stays fixed in these two-dimensional slices.
const Bio=(()=>{
  const groups={
    shell:{
      title:'The Geometry <br>of <em>Possible Life</em>',
      label:'Shells',singular:'shell',gallery:'Shell presets',
      intro:'Why do only some possible shells appear in nature? Explore George McGhee’s question by changing three rules of shell growth.',
      controls:[
        ['w','W','Whorl expansion',1.15,4.5,.01,'W tells you how much the shell grows in one turn. At 2.00, the opening doubles in diameter with each revolution.'],
        ['d','D','Distance from axis',.02,.8,.01,'D compares the distances of the inner and outer edges of the opening from the coiling axis. Raise it to make the tube narrower and open up the spiral.'],
        ['t','T','Axial translation',0,5,.01,'At zero, the opening coils in a single plane. Increasing T moves the opening farther along the axis as it grows, building a taller spire.']
      ],
      presets:forms,
      axis:['Distance from axis D','Whorl expansion W'],
      ticks:[[.1,.3,.5,.7],[1.5,2.5,3.5,4.5]],
      xy:['d','w'],fixed:{t:0,rib:0},
      mapTitle:'A map of <em>forms</em>',
      mapText:'Every point describes a shell coiled in a single plane. Pick a position to see where successive turns overlap, touch or separate.',
      key:'Known examples',
      help:'The dots mark approximate fossil and living examples. The dashed line describes contact in the smooth model.',
      examples:[
        ['Nautilus',.04,3.4,'In the living Nautilus, the last turn wraps around much of the earlier shell, leaving little of the inner spiral visible.'],
        ['Crioceras',.5,2.5,'Crioceras and Aphetoceras belonged to different lineages. Both evolved a similar loose spiral with gaps between the turns.'],
        ['Spiroceras',.7,4.5,'The widely separated turns of Spiroceras resemble those of Goldringia, a nautiloid that lived much earlier.'],
        ['Just touching',.5,2,'Hold D at 0.50 and use the up or down key to change W by one step. Watch a gap open or the turns begin to overlap.'],
        ['High drag',.5,3.5,'McGhee reports a swimming efficiency score of 8 for this hypothetical shell. The lowest score among the actively swimming ammonoids in the study was 40.']
      ]
    },
    plant:{
      title:'Branching <br><em>land plants</em>',
      label:'Plants',singular:'plant',gallery:'Plant presets',
      intro:'Early land plants carried spores in capsules at the ends of bare stems. Change how each stem forks to see how many tips grow and how high they reach.',
      controls:[
        ['angle','φ','Branch angle',5,65,1,'Each daughter stem bends this far from its parent. At 30°, the two stems form a 60° fork. Wider forks spread the tips farther apart.'],
        ['twist','γ','Fork rotation',0,90,1,'Each new fork turns around the stem by this angle. At 0° all the stems lie in one plane. At 90° successive forks are perpendicular.'],
        ['prob','P','Branching chance',0,1,.01,'After the first fork, each shoot has this chance of splitting again, up to seven levels. Fixed random thresholds keep the same branches when you return to a setting.']
      ],
      presets:[
        {name:'Spore crown',angle:27,twist:55,prob:.97},
        {name:'Cooksonia',angle:23,twist:26,prob:.48},
        {name:'Flat fan',angle:28,twist:0,prob:.90},
        {name:'Upright',angle:10,twist:72,prob:1},
        {name:'Wide forks',angle:51,twist:55,prob:.91},
        {name:'Crossed',angle:33,twist:90,prob:.76}
      ],
      axis:['Branch angle φ','Branching chance P'],
      ticks:[[10,25,40,55],[0,.25,.5,.75,1]],
      xy:['angle','prob'],fixed:{twist:55},
      mapTitle:'Plant <em>forms</em>',
      mapText:'Each new fork rotates by 55°. Move right to open the forks or up to make the shoots more likely to branch again.',
      key:'Example plants',
      help:'Compare the number of gold capsules with their average height. Each plant starts with a main stem one unit tall.',
      examples:[
        ['Single fork',25,0,'With no further branching, the two shoots of the first fork each carry one capsule.'],
        ['Tall shoots',12,.95,'Narrow forks keep most shoots close to vertical. Spores released higher up have farther to fall and can travel farther in the wind.'],
        ['Broad crown',42,.95,'The same shoots now spread across a wider area. Compare their mean height with Tall shoots.'],
        ['Full branching',27,1,'Seven rounds of branching give 128 tips. Adding tips also increases the weight that the lower stems must support.']
      ]
    },
    bryo:{
      title:'Bryozoan <br><em>colonies</em>',
      label:'Bryozoans',singular:'colony',gallery:'Colony presets',
      intro:'Tiny animals called zooids feed along a spiral of branches. Vary the spacing to see where water can flow through the colony.',
      controls:[
        ['pitch','ELEV','Helix rise',.05,.50,.01,'ELEV controls the climb of the central spiral. At 0.17, one turn rises 12.24 model units. Raising it moves successive sheets apart.'],
        ['lean','BWANG','Branch angle',10,90,1,'This is the angle between a branch and the vertical axis. At 90° the branches reach straight out. At 10° they climb almost vertically.'],
        ['spacing','XMIN','Fork spacing',12,42,1,'When the tips on either side of a branch are far enough apart, the middle branch forks. A higher threshold produces fewer forks and a more open mesh.']
      ],
      presets:[
        {name:'Archimedes',pitch:.17,lean:60,spacing:20},
        {name:'Tall helix',pitch:.32,lean:48,spacing:24},
        {name:'Flat tiers',pitch:.12,lean:90,spacing:18},
        {name:'Fine mesh',pitch:.16,lean:68,spacing:12},
        {name:'Steep cups',pitch:.20,lean:10,spacing:20},
        {name:'Open coil',pitch:.50,lean:90,spacing:20}
      ],
      axis:['Branch angle BWANG','Helix rise ELEV'],
      ticks:[[15,35,55,75,90],[.05,.15,.25,.35,.45]],
      xy:['lean','pitch'],fixed:{spacing:20},
      mapTitle:'Colony <em>geometry</em>',
      mapText:'With fork spacing fixed at 20, change the rise and branch angle. A feeding sheet needs both an incoming current and enough branches to intercept food.',
      key:'Model examples',
      help:'The dots mark simulations. Compare the two extreme forms McGhee used to explain limits on filter feeding.',
      examples:[
        ['Reference',60,.17,'These settings follow the reference simulation by Raup, McGhee and McKinney. The upper turn narrows as the youngest branches get shorter.'],
        ['Crowded sheets',10,.20,'In McGhee’s example the steep sheets offer enough resistance to slow the current, leaving stagnant water in the colony.'],
        ['Wide gaps',90,.50,'In this hypothetical colony, too much water can pass between successive turns without meeting a feeding branch.'],
        ['Low spiral',55,.08,'Lowering the rise packs more turns into a given height without changing the angle at which branches leave the axis.']
      ]
    }
  }
  for(const [family,data] of Object.entries(groups)){
    data.presets.forEach((p,i)=>{if(!p.id)p.id=family+'-'+i})
    data.dimensions=data.xy.map(key=>data.controls.find(c=>c[0]===key))
  }
  function format(key,v){
    if(['angle','twist','lean'].includes(key))return Math.round(v)+'°'
    if(key==='prob')return Math.round(v*100)+'%'
    if(key==='spacing')return String(Math.round(v))
    return v.toFixed(2)
  }
  function axes(kind){
    return groups[kind].axis
  }
  function fromUnit(control,x){
    const [,,,min,max,step]=control
    const v=Math.round((min+(max-min)*Math.max(0,Math.min(1,x)))/step)*step
    return +v.toFixed(2)
  }
  function at(kind,u,v){
    const {xy,dimensions,fixed}=groups[kind]
    return {...fixed,[xy[0]]:fromUnit(dimensions[0],u),[xy[1]]:fromUnit(dimensions[1],v)}
  }
  function describe(kind,p){
    return groups[kind].dimensions.map(([key,,label])=>label+' '+format(key,p[key])).join(', ')
  }
  function view(kind,p){
    return kind==='shell'?Shell.viewFor(p.t):Growth.viewFor(kind)
  }
  function render(canvas,kind,p,camera,mode,wire=false){
    if(kind==='shell')Shell.render(canvas,p,camera,mode,wire)
    else Growth.render(canvas,kind,p,camera,mode,wire)
  }
  function thumbnail(canvas,kind,params){
    render(canvas,kind,params,view(kind,params),'thumb')
  }
  return {groups,format,axisNames:axes,at,describe,view,render,thumbnail,fromUnit}
})()
