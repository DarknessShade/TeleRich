import React, { useMemo, useState } from 'react';
import { marked } from 'marked';
import katex from 'katex';
import { ChevronLeft, ChevronRight, Image, ExternalLink, FileText, Copy } from 'lucide-react';
import 'katex/dist/katex.min.css';

export function safeUrl(value: string, media = false) { return (media ? /^(https?:\/\/)/i : /^(https?:\/\/|tg:\/\/|mailto:|tel:|#)/i).test(value) ? value : ''; }
const RTL_CHAR = /[\u0591-\u07FF\u200F\u202B\u202E\uFB1D-\uFDFD\uFE70-\uFEFC]/;
const LTR_CHAR = /[A-Za-z\u00C0-\u02FF\u0370-\u04FF]/;
// "First strong character" direction detection: strip tags/entities, then find the
// first character that is unambiguously RTL (Persian/Arabic/Hebrew) or LTR (Latin etc.)
export function detectRtl(source: string): boolean {
 const text=source.replace(/<[^>]*>/g,' ').replace(/&[a-zA-Z#0-9]+;/g,' ');
 for(const ch of text){ if(RTL_CHAR.test(ch)) return true; if(LTR_CHAR.test(ch)) return false; }
 return false;
}
// HTML collapses raw newlines into a single space, so in HTML mode every typed line would run
// together. This turns each newline in the text into <br> (an empty line = one extra <br>, i.e. a
// visible blank line), while leaving <pre>/math content and structural gaps (lists, tables…) alone.
const BLOCK_TAGS=new Set(['p','div','h1','h2','h3','h4','h5','h6','ul','ol','li','table','caption','thead','tbody','tfoot','tr','td','th','blockquote','aside','details','summary','hr','pre','figure','figcaption','footer','br','tg-button-row','tg-collage','tg-slideshow','tg-map','tg-math-block','tg-thinking']);
const RAW_TAGS=new Set(['pre','tg-math','tg-math-block','script','style','textarea']);
const STRUCTURAL_TAGS=new Set(['ul','ol','table','thead','tbody','tfoot','tr','tg-button-row','tg-collage','tg-slideshow']);
export function htmlLineBreaks(source: string): string {
 const parts=source.replace(/\r\n?/g,'\n').split(/(<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>)/);
 const tagInfo=(part:string|undefined)=>{const m=part&&/^<(\/?)([a-zA-Z][\w:-]*)/.exec(part);return m?{closing:!!m[1],name:m[2].toLowerCase(),selfClosing:/\/>$/.test(part as string)}:null;};
 const isBoundary=(part:string|undefined)=>{if(part===undefined)return true;const t=tagInfo(part);return !!t&&BLOCK_TAGS.has(t.name);};
 const stack:string[]=[];let raw=0;
 for(let i=0;i<parts.length;i++){
  const part=parts[i];
  if(i%2===1){ // tag or comment
   const t=tagInfo(part);if(!t||t.selfClosing)continue;
   if(t.closing){const at=stack.lastIndexOf(t.name);if(at>=0)stack.length=at;if(RAW_TAGS.has(t.name)&&raw>0)raw--;}
   else if(!['br','hr','img','input'].includes(t.name)){stack.push(t.name);if(RAW_TAGS.has(t.name))raw++;}
   continue;
  }
  if(raw>0||!part.includes('\n'))continue;
  const top=stack[stack.length-1];
  if(top&&STRUCTURAL_TAGS.has(top))continue; // whitespace between <li>, <tr>, … is just formatting
  let text=part;
  const before=isBoundary(parts[i-1]),after=isBoundary(parts[i+1]);
  // a newline right after / right before a block tag (or <br>) is just source formatting, not a typed line;
  // if only whitespace sits between two blocks, that same newline serves both sides (so "\n\n" = one blank line)
  if(before&&after&&!text.trim())text=text.replace(/^[ \t]*\n/,'');
  else{if(before)text=text.replace(/^[ \t]*\n/,'');if(after)text=text.replace(/\n[ \t]*$/,'');}
  parts[i]=text.replace(/[ \t]*\n/g,'<br>');
 }
 return parts.join('');
}
function Spoiler({children}:{children:React.ReactNode}) { const [open,setOpen]=useState(false); return <button className={'spoiler '+(open?'revealed':'')} onClick={()=>setOpen(!open)} title="Click to reveal">{children}</button>; }
function MediaImage({src,alt}:{src:string;alt:string}) {const [error,setError]=useState(false);return !error&&src&&!src.includes('telegram.org/example/')?<img src={src} alt={alt||'Message image'} loading="lazy" onError={()=>setError(true)}/>:<div className="media-placeholder"><Image size={28}/><span>{alt||'Your image goes here'}</span><small>Replace the example URL with your media</small></div>;}
function Slides({items,caption}:{items:React.ReactNode[];caption:React.ReactNode}) {const [active,setActive]=useState(0);return <div className="slideshow">{items[active]}<div className="slide-navigation"><button onClick={()=>setActive((active-1+items.length)%items.length)} aria-label="Previous slide"><ChevronLeft size={15}/></button><span>{active+1} / {items.length}</span><button onClick={()=>setActive((active+1)%items.length)} aria-label="Next slide"><ChevronRight size={15}/></button></div>{caption}</div>;}
function MathText({text,block}:{text:string;block:boolean}){let result='';try{result=katex.renderToString(text,{throwOnError:false,displayMode:block,trust:false,strict:false});}catch{return <code>{text}</code>;}return <span className={block?'math-block':'math-inline'} dangerouslySetInnerHTML={{__html:result}}/>;}
export function RichPreview({source,mode='markdown',onAction=()=>{},rtl='auto'}:{source:string;mode?:string;onAction?:(message:string)=>void;rtl?:'auto'|'ltr'|'rtl'}) {
 const detectedRtl=useMemo(()=>detectRtl(source),[source]);
 const isRtl=rtl==='auto'?detectedRtl:rtl==='rtl';
 const nodes=useMemo(()=>{
  let html=source;
  if(mode==='blocks'){try{const blocks=JSON.parse(source);html=(Array.isArray(blocks)?blocks:blocks.blocks||[]).map((b:any)=>b.text?.text||b.text||'').join('\n\n');}catch{html='Invalid block JSON';}}
  if(mode!=='html') {
   const notes:Record<string,string>={};
   html=html.replace(/^\[\^([^\]]+)\]:\s*(.+)$/gm,(_,id,text)=>{notes[id]=text;return '';});
   html=html.replace(/\[\^([^\]]+)\]/g,(_,id)=>`<sup><a href="#note-${id}">${id}</a></sup>`);
   html=html.replace(/\$\$([\s\S]+?)\$\$/g,'<tg-math-block>$1</tg-math-block>').replace(/(?<!\$)\$([^\s$][^$\n]*?)\$(?!\$)/g,'<tg-math>$1</tg-math>');
   html=html.replace(/==([^=\n]+)==/g,'<mark>$1</mark>').replace(/\|\|([^|]+)\|\|/g,'<tg-spoiler>$1</tg-spoiler>');
   html=marked.parse(html,{async:false,gfm:true,breaks:true}) as string;
   html+=Object.entries(notes).map(([id,text])=>`<footer id="note-${id}"><sup>${id}</sup> ${text}</footer>`).join('');
  } else html=htmlLineBreaks(html);
  html=html.replace(/<(tg-map|tg-emoji|video|audio)([^>]*?)\s*\/>/g,'<$1$2></$1>');
  return Array.from(new DOMParser().parseFromString(html,'text/html').body.childNodes);
 },[source,mode]);
 const render=(node:Node,key:number|string):React.ReactNode=>{
  if(node.nodeType===3) return node.textContent;
  if(node.nodeType!==1)return null;
  const el=node as Element,tag=el.tagName.toLowerCase(), attr=(a:string)=>el.getAttribute(a)||'';
  const children=Array.from(el.childNodes).map((n,i)=>render(n,i));
  if(['script','style','iframe','object','embed','form','svg','link','meta'].includes(tag))return null;
  if(tag==='tg-spoiler')return <Spoiler key={key}>{children}</Spoiler>;
  if(tag==='tg-math'||tag==='tg-math-block')return <MathText key={key} text={el.textContent||''} block={tag==='tg-math-block'}/>;
  if(tag==='tg-time')return <time key={key} className="rich-time" title={new Date(Number(attr('unix'))*1000).toLocaleString()}>{attr('unix')?new Date(Number(attr('unix'))*1000).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):children}</time>;
  if(tag==='tg-emoji')return <span key={key} title={'Custom emoji: '+attr('emoji-id')}>{children}</span>;
  if(tag==='tg-thinking')return <div key={key} className="thinking"><i/>{children}</div>;
  if(tag==='tg-button-row')return <div key={key} className={'rich-button-row align-'+(attr('align')||'left')}>{children}</div>;
  if(tag==='tg-button') {const type=attr('type'),style=attr('style');return <button key={key} className={'rich-button style-'+style} disabled={type==='disabled'} onClick={()=>{if(type==='copy_text')navigator.clipboard.writeText(attr('text')).then(()=>onAction('Text copied to clipboard')).catch(()=>onAction('Clipboard access unavailable'));else if(type==='url'&&safeUrl(attr('url')))window.open(safeUrl(attr('url')),'_blank','noopener,noreferrer');else onAction(type==='callback_data'?'Preview callback: '+attr('data'):'This '+type+' action runs inside Telegram.');}}>{children}{type==='url'?<ExternalLink size={12}/>:type==='copy_text'?<Copy size={12}/>:null}</button>;}
  if(tag==='tg-map'){const lat=Number(attr('lat')),lon=Number(attr('long'));if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return <p key={key}>Invalid map coordinates</p>;return <div key={key} className="rich-map"><iframe title="Location preview" loading="lazy" src={`https://www.openstreetmap.org/export/embed.html?bbox=${lon-.015},${lat-.012},${lon+.015},${lat+.012}&layer=mapnik&marker=${lat},${lon}`}/><small>📍 {lat}, {lon} · Zoom {attr('zoom')||14}</small></div>;}
  if(tag==='tg-collage')return <div key={key} className="rich-collage">{children}</div>;
  if(tag==='tg-slideshow'){const items=Array.from(el.children).filter(x=>x.tagName!=='FIGCAPTION').map((n,i)=>render(n,i));return items.length?<Slides key={key} items={items} caption={Array.from(el.children).filter(x=>x.tagName==='FIGCAPTION').map((n,i)=>render(n,i))}/>:null;}
  if(tag==='tg-document'||(tag==='img'&&/\.[a-z0-9]{1,8}(\?|$)/i.test(attr('src'))&&!/\.(jpe?g|png|webp|gif|bmp|avif|mp4|webm|mov|mp3|m4a|ogg|oga|opus|wav|flac)(\?|$)/i.test(attr('src')))){const src=safeUrl(attr('src'),true);const label=el.textContent?.trim()||decodeURIComponent(src.split('?')[0].split('/').pop()||'file');return <a key={key} className="document-link" href={src||undefined} target="_blank" rel="noopener noreferrer"><FileText size={19}/>{label}</a>;}
  if(tag==='img'){const src=safeUrl(attr('src'),true);if(/\.(mp4|webm|mov)(\?|$)/i.test(src))return <video key={key} src={src} controls/>;if(/\.(ogg|oga|opus|mp3|m4a|wav|flac)(\?|$)/i.test(src))return <audio key={key} src={src} controls/>;return <MediaImage key={key} src={src} alt={attr('alt')}/>;}
  if(tag==='video'&&/\.gif(\?|$)/i.test(attr('src')))return <MediaImage key={key} src={safeUrl(attr('src'),true)} alt=""/>;
  if(tag==='video'||tag==='audio')return React.createElement(tag,{key,src:safeUrl(attr('src'),true),controls:true,preload:'none'},children);
  if(tag==='a'){const href=safeUrl(attr('href'));if(href.startsWith('tg://document'))return <a key={key} className="document-link" href={href}><FileText size={19}/>{children}</a>;return <a key={key} href={href||undefined} id={attr('name')||attr('id')||undefined} target={href.startsWith('#')?undefined:'_blank'} rel="noopener noreferrer">{children}</a>;}
  if(tag==='blockquote'&&el.hasAttribute('expandable'))return <details key={key} className="expandable-quote"><summary>Expandable quotation</summary><blockquote>{children}</blockquote></details>;
  if(tag==='input')return attr('type')==='checkbox'?<input key={key} type="checkbox" defaultChecked={el.hasAttribute('checked')}/>:null;
  const allowed=['p','b','strong','em','i','u','ins','s','del','mark','sub','sup','h1','h2','h3','h4','h5','h6','br','hr','pre','code','blockquote','aside','cite','details','summary','table','caption','thead','tbody','tr','th','td','ul','ol','li','footer','figcaption','span','div'];
  if(!allowed.includes(tag))return <React.Fragment key={key}>{children}</React.Fragment>;
  const props:Record<string,any>={key};if(attr('id'))props.id=attr('id');
  if(tag==='details')props.open=el.hasAttribute('open');
  if(tag==='table')props.className=[el.hasAttribute('bordered')?'bordered':'',el.hasAttribute('striped')?'striped':'',el.hasAttribute('compact')?'compact':''].join(' ');
  if(tag==='td'||tag==='th'){if(attr('colspan'))props.colSpan=Math.min(20,Number(attr('colspan')));if(attr('rowspan'))props.rowSpan=Math.min(30,Number(attr('rowspan')));props.style={textAlign:['left','center','right'].includes(attr('align'))?attr('align'):undefined,verticalAlign:['top','middle','bottom'].includes(attr('valign'))?attr('valign'):undefined};}
  return React.createElement(tag,props,['br','hr'].includes(tag)?undefined:children);
 };
 return <div className="rich-content" dir={isRtl?'rtl':'ltr'}>{nodes.map((n,i)=>render(n,i))}</div>;
}
