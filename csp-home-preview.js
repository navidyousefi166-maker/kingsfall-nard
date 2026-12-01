
import {initial} from './rules.js';
const field=document.getElementById('preview');
initial().p.forEach((n,i)=>{
 const top=i>=12,col=top?i-12:11-i;
 const p=document.createElement('div');
 p.className='point '+(top?'':'bottom ')+(i%2?'alt':'');
 p.style.gridColumn=col+1+(col>=6?1:0);p.style.gridRow=top?'1':'2';
 for(let j=0;j<Math.abs(n);j++){const chip=document.createElement('span');chip.className='stone '+(n>0?'ivory':'onyx');p.append(chip)}
 field.append(p);
});
try{
 const current=JSON.parse(localStorage.getItem('nard-v1'));
 const local=current?.cpu===false?current:JSON.parse(localStorage.getItem('nard-local'));
 if(local?.cpu===false&&!local.winner)document.getElementById('resume-local').hidden=false;
}catch{}
