const translations: Record<string, string> = {
  '主菜单':'Main menu', '操作指南':'Controls', '设置':'Settings', '手势交互射击靶场':'HANDS-FREE TARGET RANGE', '零触点':'ZERO TOUCH', '用双手进入靶场':'Play with your hands',
  '选择游戏视角':'CHOOSE YOUR VIEW', '街机':'Arcade', '固定镜头，移动准星':'Fixed view, move the reticle', '沉浸':'Immersive', '固定准星，移动镜头':'Fixed reticle, move the view',
  '进入靶场':'Enter range', '连接摄像头':'Connect camera', '训练舱':'TRAINING HALL', '键鼠可用':'Mouse & keyboard ready', '摄像头画面仅在本机处理':'Camera processing stays on this device',
  '自由靶场':'Free range', '实时成绩':'Live statistics', '命中 / 射击':'HITS / SHOTS', '命中率':'ACCURACY', '连击':'STREAK', '暂停':'Pause',
  '键鼠输入':'Mouse & keyboard', '右手':'RIGHT', '左手':'LEFT', '等待入镜':'Waiting for hand', '换弹':'Reload', '切换':'Switch', '检视':'Inspect',
  'ARC / 脉冲':'ARC / PULSE', 'PRISM / 棱镜':'PRISM / PRISM', '本地摄像头预览':'Local camera preview', '实时':'LIVE', '隐藏摄像头小窗':'Hide camera preview',
  '关闭':'Close', '双手移入画面，右手放在身体右侧。保持肩膀放松，从小幅度移动开始。':'Place both hands in view, with your right hand on your right. Relax your shoulders and start with small movements.',
  '左键':'LMB', '右键':'RMB', '射击':'Fire', '开镜':'Aim', '返回':'Back', '手势与校准':'Hand tracking & calibration',
  '将右手掌心放在舒适的中间位置，保持不捏合，再点击校准。键鼠可随时启用。':'Hold your right palm in a comfortable central position, release your pinch, then calibrate. Mouse and keyboard are always available.',
  '摄像头未开启':'Camera is off', '开启摄像头':'Start camera', '校准中心':'Calibrate center', '确认':'Confirm', '音量':'Volume', '手势灵敏度':'Gesture sensitivity',
  '画质':'Graphics', '流畅':'Performance', '均衡':'Balanced', '高':'High', '实时手势状态':'Gesture status', '关键点叠层':'Landmark overlay', '摄像头小窗':'Camera preview',
  '缩小':'Small', '录屏':'Recording', '摄像头与校准':'Camera & calibration', '完成':'Done', '已暂停':'Paused', '继续':'Resume', '继续训练':'Resume',
  '重置统计':'Reset statistics', '结束本次训练':'End session', '训练结束':'Session complete', '本次成绩':'Session results', '返回菜单':'Main menu', '再来一局':'Play again',
  '掌心移动':'Move palm', '右掌控制瞄准':'Aim with your right palm', '拇指与中指捏合':'Thumb–middle pinch', '右手射击，松开复位':'Pinch to fire, release to reset',
  '竖起拇指':'Thumbs up', '左手换弹':'Left hand reloads', '握拳':'Closed fist', '左手持续开镜，松开退出':'Hold left fist to aim', 'V 字':'Victory sign',
  '左手切换设备':'Switch devices with left hand', 'OK 手势':'OK sign', '左手检视设备':'Inspect device with left hand',
  '伸直食指':'Straighten index finger', '松开捏合':'Release pinch', '掌心追踪':'Tracking palm', '已捏合':'Pinched', '待命':'Ready',
  '摄像头工作中':'Camera is active', '正在连接摄像头':'Connecting camera', '摄像头 · 手势输入':'Camera · hand tracking', '摄像头 · 等待右手':'Camera · waiting for right hand',
  '正在载入…':'Loading…', '关闭摄像头':'Stop camera', '正在连接摄像头并加载本地手势模型…':'Connecting camera and loading local hand model…',
  '保持右掌稳定，正在采集中心位置…':'Hold your right palm steady while the center is captured…', '中心已校准。可以进入靶场。':'Center calibrated. Ready to enter.',
  '右掌移动较多，请保持稳定后再试。':'Your palm moved too much. Hold steady and try again.', '右掌已识别，可以校准。':'Right palm detected. Ready to calibrate.',
  '摄像头已连接。请让右掌进入画面。':'Camera connected. Place your right hand in view.', '街机视角':'Arcade mode', '沉浸视角':'Immersive mode',
  '射击次数':'Shots', '命中次数':'Hits', '最佳连击':'Best streak', '装填中':'Reloading', '能量耗尽 · 左手竖拇指换弹':'Out of charge · left thumbs up to reload',
  '能量耗尽 · 按 R 换弹':'Out of charge · press R to reload', '统计已重置':'Statistics reset', '摄像头已断开，已切换键鼠':'Camera disconnected. Mouse and keyboard are active.',
  '浏览器未授权摄像头。请在站点权限中允许后重试。':'Camera permission denied. Allow camera access in your browser and retry.',
  '未找到可用摄像头。':'No camera found.', '暂时无法读取摄像头。请检查是否有其他程序正在使用。':'Camera unavailable. Check whether another app is using it.',
  '摄像头连接已中断。':'Camera disconnected.', '摄像头需要 HTTPS 或 localhost。':'Camera access requires HTTPS or localhost.',
  '图形连接已中断，请刷新页面后重试。':'Graphics connection lost. Refresh to retry.', '部分场景资源暂时无法读取。':'Some scene assets could not be loaded.',
  '当前浏览器无法创建三维画面。请检查 WebGL 支持和图形加速设置。':'Unable to create the 3D view. Check WebGL support and hardware acceleration.'
};
let language: 'en' | 'zh-CN' = localStorage.getItem('zerotouch.language') === 'zh-CN' ? 'zh-CN' : 'en';
const originals = new WeakMap<Node, string>();
const attributes = new WeakMap<Element, Map<string, string>>();
let rendering = false;

function translate(value: string) {
  if (language === 'zh-CN') return value;
  const trimmed = value.trim();
  if (!translations[trimmed]) return value;
  return value.replace(trimmed, translations[trimmed]);
}
function visit(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    const node = root as Text;
    const value = node.data;
    const previous = originals.get(node);
    if (!previous || (value !== previous && value !== translateForEnglish(previous))) originals.set(node, value);
    const translated = translate(originals.get(node) ?? value);
    if (node.data !== translated) node.data = translated;
    return;
  }
  if (!(root instanceof Element) || ['SCRIPT', 'STYLE'].includes(root.tagName)) return;
  for (const name of ['aria-label', 'title']) {
    const value = root.getAttribute(name);
    if (!value) continue;
    let values = attributes.get(root);
    if (!values) { values = new Map(); attributes.set(root, values); }
    if (!values.has(name)) values.set(name, value);
    const translated = translate(values.get(name)!);
    if (translated !== value) root.setAttribute(name, translated);
  }
  root.childNodes.forEach(visit);
}
function translateForEnglish(value: string) {
  const trimmed = value.trim();
  return translations[trimmed] ? value.replace(trimmed, translations[trimmed]) : value;
}
function refresh() {
  if (rendering) return;
  rendering = true;
  document.documentElement.lang = language;
  visit(document.body);
  document.querySelectorAll<HTMLButtonElement>('[data-language]').forEach(button => {
    button.textContent = language === 'en' ? '简体中文' : 'English';
    button.setAttribute('aria-label', language === 'en' ? 'Switch to Simplified Chinese' : 'Switch to English');
  });
  rendering = false;
}
export function initLanguage() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nav-control language-control';
  button.dataset.language = '';
  document.querySelector('.menu-head nav')?.append(button);
  const settingsButton = button.cloneNode(true) as HTMLButtonElement;
  document.querySelector('#settings .dialog-foot')?.prepend(settingsButton);
  for (const control of [button, settingsButton]) control.addEventListener('click', () => {
    language = language === 'en' ? 'zh-CN' : 'en';
    try { localStorage.setItem('zerotouch.language', language); } catch { /* Session-only preference. */ }
    refresh();
  });
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'characterData') visit(record.target);
      else record.addedNodes.forEach(visit);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  refresh();
}
