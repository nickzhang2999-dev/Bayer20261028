(function(){
var WD = ['周日','周一','周二','周三','周四','周五','周六'];
  function rows(kw){
    var k = (kw || '').trim().toLowerCase();
    return (window.MINUTES || []).filter(function(m){
      if(!!m.deleted !== !!window.minutesShowDeleted) return false;
      if(!k) return true;
      var hay = [m.title, m.summary, m.party, m.type, m.who.a, m.who.b, m.searchText || ''].join(' ').toLowerCase();
      return hay.indexOf(k) >= 0;
    }).sort(function(a,b){ return b.date.localeCompare(a.date); });
  }

  function renderList(){
    var box = document.getElementById('mnList');
    var list = rows(document.getElementById('mnSearch').value);
    document.getElementById('mnCount').textContent = (window.MINUTES || []).filter(m=>!!m.deleted===!!window.minutesShowDeleted).length;

    if(!list.length){
      box.innerHTML = '<div class="mnempty">没有匹配的会议纪要，换个关键词试试</div>';
      return;
    }

    box.innerHTML = list.map(function(m){
      var d = new Date(m.date + 'T00:00:00');
      var tags = '<span class="mtag time">' + m.time + '</span>'
               + '<span class="mtag party">' + m.party + '</span>'
               + '<span class="mtag">' + m.type + '</span>'
               + (m.status === '示例'
                    ? '<span class="mtag demo">示例</span>'
                    : '<span class="mtag done">' + m.status + '</span>');
      return '<div class="mnentry"><a class="mnrow" href="#minutes/' + encodeURIComponent(m.id) + '">'
        + '<div class="mndate">'
        +   '<div class="mm">' + (d.getMonth()+1) + ' 月</div>'
        +   '<div class="dd">' + ('0' + d.getDate()).slice(-2) + '</div>'
        +   '<div class="wk">' + WD[d.getDay()] + '</div>'
        + '</div>'
        + '<div class="mnmain">'
        +   '<div class="mt">' + m.title + '</div>'
        +   '<div class="mssum">' + m.summary + '</div>'
        +   '<div class="mtags">' + tags + '</div>'
        + '</div>'
        + '<div class="mnarrow">›</div>'
        + '</a><div class="mnactions">'
        + (m.deleted ? '<button class="mini" data-minute-restore="' + encodeURIComponent(m.id) + '">恢复</button>' : '<button class="mini" data-minute-edit="' + encodeURIComponent(m.id) + '">编辑</button><button class="mini mn-delete" data-minute-delete="' + encodeURIComponent(m.id) + '">删除</button>')
        + '</div></div>';
    }).join('');
    box.querySelectorAll('[data-minute-edit]').forEach(b=>b.onclick=()=>window.editMinute(decodeURIComponent(b.dataset.minuteEdit)));
    box.querySelectorAll('[data-minute-delete]').forEach(b=>b.onclick=()=>window.deleteMinute(decodeURIComponent(b.dataset.minuteDelete)));
    box.querySelectorAll('[data-minute-restore]').forEach(b=>b.onclick=()=>window.restoreMinute(decodeURIComponent(b.dataset.minuteRestore)));
  }

  function block(b){
    if(b.type === 'verdict'){
      return '<div class="mnsec"><h3>' + b.h + '</h3><div class="verdict">' + b.text + '</div></div>';
    }
    if(b.type === 'list'){
      return '<div class="mnsec"><h3>' + b.h + '</h3><ul class="mnul">'
        + b.items.map(function(i){ return '<li>' + i + '</li>'; }).join('')
        + '</ul></div>';
    }
    if(b.type === 'risk'){
      return '<div class="mnsec"><h3>' + b.h + '</h3><div class="mnrisk">'
        + b.items.map(function(i){
            return '<div class="ritem"><div class="rt">' + i.t + '</div><p>' + i.p + '</p></div>';
          }).join('')
        + '</div></div>';
    }
    if(b.type === 'chain'){
      return '<div class="mnsec"><h3>' + b.h + '</h3><div class="mnchain">'
        + b.items.map(function(s, i){
            return '<div class="mnstep"><div class="sn">STEP ' + (i+1) + '</div><div class="st">' + s + '</div></div>';
          }).join('')
        + '</div></div>';
    }
    if(b.type === 'todo'){
      return '<div class="mnsec"><h3>' + b.h + '</h3><table class="mntodo"><thead><tr>'
        + '<th></th><th>事项</th><th>负责人</th><th>时间</th><th>优先级</th>'
        + '</tr></thead><tbody>'
        + b.items.map(function(t, i){
            return '<tr>'
              + '<td class="n">' + (i+1) + '</td>'
              + '<td>' + t.t + '</td>'
              + '<td><span class="who">' + t.who + '</span></td>'
              + '<td>' + t.when + '</td>'
              + '<td><span class="pri ' + (t.pri === '高' ? 'hi' : 'mid') + '">' + t.pri + '优</span></td>'
              + '</tr>';
          }).join('')
        + '</tbody></table></div>';
    }
    return '';
  }

  function renderDetail(id){
    var box = document.getElementById('mnDetail');

    var list = window.MINUTES || [];
    var m = list.filter(function(x){ return x.id === id; })[0];

    if(!m){
      box.innerHTML = '<div class="mnempty">未找到该会议纪要，请返回列表查看</div>';
      return;
    }



    var d = new Date(m.date + 'T00:00:00');
    var head = '<div class="mndhead">'
      + '<div class="kicker">会议纪要 · MEETING MINUTES</div>'
      + '<h1>' + m.title + '</h1>'
      + '<div class="mndmeta">'
      +   '<span class="mtag time">' + m.date.replace(/-/g,'/') + ' ' + WD[d.getDay()] + ' ' + m.time + '</span>'
      +   (m.code && m.code !== '—' ? '<span class="mtag time">会议号 ' + m.code + '</span>' : '')
      +   '<span class="mtag party">' + m.party + '</span>'
      +   '<span class="mtag">' + m.type + '</span>'
      +   (m.status === '示例' ? '<span class="mtag demo">示例</span>' : '<span class="mtag done">' + m.status + '</span>')
      +   '<button class="copybtn" id="copyLink" style="margin-left:6px">复制链接</button>'
      + '</div>'
      + '<div class="mndwho"><b>甲方</b>　' + m.who.a + '　｜　<b>乙方</b>　' + m.who.b + '</div>'
      + '</div>';

    var body = '<div class="mndbody">' + m.blocks.map(block).join('') + '</div>';
    var src = m.src ? '<div class="mnsrc">' + m.src + '</div>' : '';

    box.innerHTML = head + body + src + '<div class="mnfoot"></div>';

    var btn = document.getElementById('copyLink');
    if(btn){
      btn.onclick = function(){
        var url = location.origin + location.pathname + '#minutes/' + encodeURIComponent(m.id);
        var done = function(){ btn.textContent = '已复制'; setTimeout(function(){ btn.textContent = '复制链接'; }, 1600); };
        if(navigator.clipboard && navigator.clipboard.writeText){
          navigator.clipboard.writeText(url).then(done, done);
        }else{
          var ta = document.createElement('textarea');
          ta.value = url; document.body.appendChild(ta); ta.select();
          try{ document.execCommand('copy'); }catch(e){}
          document.body.removeChild(ta); done();
        }
      };
    }
  }


window.renderMinutes = function(){
  var id = location.hash.startsWith('#minutes/') ? decodeURIComponent(location.hash.slice(9)) : '';
  document.getElementById('mnListPane').hidden = !!id;
  document.getElementById('mnDetailPane').hidden = !id;
  if(id) renderDetail(id); else renderList();
};
document.getElementById('mnSearch').addEventListener('input', renderList);
window.addEventListener('hashchange', function(){
  var view = location.hash.slice(1).split('/')[0];
  if(['daily','week','minutes','admin'].includes(view)) setView(view);
});
if(document.getElementById('view-minutes').classList.contains('on')) window.renderMinutes();
})();
