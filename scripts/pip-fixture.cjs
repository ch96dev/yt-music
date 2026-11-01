// Real HTMLMediaElement, deterministic local PCM data, no Google traffic/session.
const wav = Buffer.alloc(44 + 8000 * 2 * 2);
wav.write('RIFF', 0);
wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(8000, 24);
wav.writeUInt32LE(16000, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(wav.length - 44, 40);
module.exports = `<!doctype html><html><head><meta charset="utf-8"></head><body style="background:#16181e;color:white">
<ytmusic-app style="display:block;width:600px;height:400px"><ytmusic-nav-bar style="display:block;height:50px">Local PiP fixture</ytmusic-nav-bar>
<ytmusic-player-bar><div class="title"></div><div class="byline"><a></a></div><img>
<button class="previous-button">Previous</button><button class="play-pause-button">Toggle</button><button class="next-button">Next</button>
<input id="volume-slider" type="range" min="0" max="100" value="50"><input id="expand-volume-slider" type="range" min="0" max="100" step="5" value="50"></ytmusic-player-bar>
<div id="movie_player"><audio id="media" src="data:audio/wav;base64,${wav.toString('base64')}"></audio></div></ytmusic-app>
<script>
const media = document.getElementById('media'); const slider = document.getElementById('volume-slider');
window.fixture = { index: 0, toggles: 0, previous: 0, next: 0, automatic: 0, auto: false, volumeApiCalls: 0, volumeInputs: 0 };
function metadata() {
 document.querySelector('.title').textContent = ['First song', 'Second song with a very long title '.repeat(6), 'Third song'][fixture.index];
 document.querySelector('.byline a').textContent = ['First artist', 'Second artist '.repeat(12), 'Third artist'][fixture.index];
}
function step(delta) { fixture.index=(fixture.index+delta+3)%3; media.currentTime=0; metadata(); }
document.querySelector('.previous-button').onclick=()=>{fixture.previous++;step(-1)};
document.querySelector('.next-button').onclick=()=>{fixture.next++;step(1)};
document.querySelector('.play-pause-button').onclick=()=>{fixture.toggles++;media.paused?media.play().catch(()=>{}):media.pause()};
// Like the service, the player API changes audio without repainting player-bar sliders.
document.getElementById('movie_player').setVolume=value=>{fixture.volumeApiCalls++;media.volume=value/100};
document.getElementById('movie_player').unMute=()=>media.muted=false;
slider.oninput=()=>{fixture.volumeInputs++;media.volume=Number(slider.value)/100;media.muted=false};
media.onended=()=>{if(fixture.auto){fixture.automatic++;step(1);media.play()}};
media.volume=.5; metadata();
</script></body></html>`;
