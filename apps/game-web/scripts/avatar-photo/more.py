"""people.py가 적은 주문을 그린다. 글 주문만 넣고 사진이나 다른 그림은 넣지 않는다. 이미 있는 그림은 건너뛴다.
준비는 draw.py와 같다. 쓰기: python scripts/avatar-photo/more.py MODEL JOBS.json RAW      (CPU 4개, 메모리 15GB에서 한 장에 약 40초)"""

import gc, hashlib, json, os, sys
import torch
from diffusers import Flux2KleinPipeline

MODEL, JOBS, RAW = sys.argv[1:4]
N = 640
torch.set_grad_enabled(False)
os.makedirs(f'{RAW}/글', exist_ok=True)
jobs = [(n, *v) for n, v in json.load(open(JOBS)).items() if not os.path.exists(f'{RAW}/{n}.png')]
at = lambda s: f'{RAW}/글/{hashlib.sha1(s.encode()).hexdigest()}.pt'
# 메모리가 모자라 글 모델을 먼저 다 쓰고 내린 다음 그림 모델을 올린다
pipe = Flux2KleinPipeline.from_pretrained(MODEL, transformer=None, vae=None, torch_dtype=torch.bfloat16)
for _, text, *_ in jobs:
    if not os.path.exists(at(text)):
        torch.save(pipe.encode_prompt(prompt=text, device='cpu')[0].float(), at(text))
del pipe
gc.collect()
pipe = Flux2KleinPipeline.from_pretrained(MODEL, text_encoder=None, tokenizer=None, torch_dtype=torch.bfloat16)
for n, text, seed, *_ in jobs:
    e = torch.load(at(text)).to(torch.bfloat16)
    pipe(prompt_embeds=e, height=N, width=N, num_inference_steps=4, guidance_scale=1.0, generator=torch.Generator().manual_seed(seed)).images[0].save(f'{RAW}/{n}.png')
    print(n, flush=True)
