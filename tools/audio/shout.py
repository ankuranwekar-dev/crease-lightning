"""Voices for the crowd and the players: many people, many pitches. The crowd itself is mixed from these in mix.py."""
import os, sys, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
O, M = sys.argv[1:3]; k = Kokoro(f'{M}/kokoro-v1.0.onnx', f'{M}/voices-v1.0.bin'); os.makedirs(O, exist_ok=True)
allv = ['af_alloy','af_bella','af_heart','af_jessica','af_kore','af_nova','af_sarah','am_adam','am_echo','am_eric','am_fenrir','am_liam','am_michael','am_onyx','am_puck','bf_alice','bf_emma','bf_isabella','bf_lily','bm_daniel','bm_fable','bm_george','bm_lewis','if_sara','im_nicola','hm_omega','hm_psi','hf_alpha','hf_beta','em_alex','pm_alex']
men = [v for v in allv if v[1] == 'm']
def go(name, text, voices, speeds):
    for i, v in enumerate(voices):
        f = f'{O}/{name}_{i:02d}.wav'
        if os.path.exists(f): continue
        a, sr = k.create(text if isinstance(text, str) else text[i % len(text)], voice=v, speed=speeds[i % len(speeds)], lang='en-gb' if v[0] == 'b' else 'en-us'); sf.write(f, a.astype('f4'), sr, subtype='PCM_16')
go('yeah', ['Yeaaaaaah!', 'Yeeeeeah!', 'Waaaaay!', 'Yesssss! Yeaaaah!', 'Woooooo!'], allv, [.7, .8, .75])
go('ooh', ['Ooooooooh!', 'Ohhhhhhh!', 'Ooooh!', 'Oooooh, no!'], allv, [.7, .75, .8])
go('aww', ['Awwwwww.', 'Ohhhhh.', 'Awwww, no.'], allv, [.7, .75])
go('talk', ['Did you see the one before lunch, it nearly took his head off, honestly.', 'I said to him, two sugars, not three, and he just laughed at me.', 'They need another wicket before the break or this is going away from them.', 'Pass the crisps along, will you, and sit down, we cannot see.', 'My father brought me here when I was nine years old, same seat.', 'He should have a man at deep cover, everybody knows that.', 'Is it going to rain? It looks as if it might rain over there.'], allv, [1.0, 1.1, .95])
go('howzat', ["How's that!", 'Howzaaaaat!', "How is thaaaat!", 'Howzat, umpire!'], men, [.9, .85, 1.0])
go('yes', ['Yes!', 'Yes, one!', 'Run!'], men[:9], [1.2]); go('no', ['No!', 'No! Wait!', 'Stay there!'], men[:9], [1.2]); go('two', ['Two! Come back!', 'Two there!', 'Yes, again!'], men[:9], [1.2]); go('catch', ['Catch it!', 'Mine!', 'Up! Catch!'], men[:9], [1.2]); go('bowled', ['Come on!', 'Yes! Come on!', 'Get in!'], men[:12], [1.0]); go('field', ['Good stop!', 'Well bowled!', 'Keep it there!', 'Nice, nice!', "Come on, boys!", 'Watch the single!'], men, [1.05]); go('over', ['Over!', 'Over.'], ['bm_george', 'bm_daniel'], [1.0]); go('ump', ['No ball!', 'Wide ball.', 'Play!'], ['bm_daniel', 'bm_daniel', 'bm_daniel'], [1.0])
print('done')
