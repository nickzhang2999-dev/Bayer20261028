(function(){
 function mount(root=document,options={}){
  const $=id=>root.querySelector('#'+id);
  const show=tab=>{const dev=tab==='development';$('planPanel').hidden=dev;$('developmentPanel').hidden=!dev;$('add').hidden=dev;$('stats').hidden=false;if(!options.embedded)history.replaceState(null,'',dev?'#development':'#plans');if(dev)ProjectDevelopment.render('project');};
  window.showProjectTab=show;$('developmentTab').onclick=()=>show('development');$('returnPlans').onclick=()=>{show('plans');$('activeTab').click();};show(!options.embedded&&location.hash==='#development'?'development':'plans');return {show};
 }
 window.ProjectTabs={mount};if(document.getElementById('planPanel'))mount();
})();
