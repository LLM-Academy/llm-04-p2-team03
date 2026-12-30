addEventListener("install",()=>skipWaiting());
addEventListener("activate",(e)=>e.waitUntil(clients.claim()));
addEventListener("push",(e)=>{const m=e.data?.json()||{title:"자리나들이"};e.waitUntil(registration.showNotification(m.title,{body:m.body,tag:m.tag,data:{url:m.url||"/"},icon:"/icon-192.png",actions:m.actions||[]}));});
addEventListener("notificationclick",(e)=>{e.notification.close();e.waitUntil(clients.openWindow(e.notification.data.url));});
