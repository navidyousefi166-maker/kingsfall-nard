try{
 const current=JSON.parse(localStorage.getItem('nard-v1'));
 const local=current?.cpu===false?current:JSON.parse(localStorage.getItem('nard-local'));
 if(local?.cpu===false&&!local.winner)document.getElementById('resume-local').hidden=false;
}catch{}
