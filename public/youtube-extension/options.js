const $ = id => document.getElementById(id);
async function call(message) { const result = await chrome.runtime.sendMessage(message); if (!result.ok) throw new Error(result.error); return result; }
function render(state) {
  $('paired').hidden = !state.paired; $('pair-form').hidden = state.paired;
  $('profile').textContent = state.profile; $('port').value = state.port;
}
$('pair-form').onsubmit = async event => {
  event.preventDefault(); $('connect').disabled = true; $('status').textContent = 'Wird verbunden …';
  try { render(await call({ type: 'pair', code: $('code').value, port: $('port').value })); $('code').value = ''; $('status').textContent = 'Verbunden. YouTube oder YouTube Music öffnen und einen Titel abspielen.'; }
  catch (error) { $('status').textContent = error.message || 'Island Now starten und erneut versuchen.'; }
  finally { $('connect').disabled = false; }
};
$('disconnect').onclick = async () => {
  $('disconnect').disabled = true;
  try { render(await call({ type: 'disconnect' })); $('status').textContent = 'Verbindung getrennt.'; }
  catch (error) { $('status').textContent = error.message; }
  finally { $('disconnect').disabled = false; }
};
call({ type: 'status' }).then(render, error => { $('status').textContent = error.message; });
