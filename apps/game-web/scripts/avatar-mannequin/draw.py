"""쓰기: python draw.py JOBS.json MODEL. JOBS는 이름 -> [주문, 씨앗, 고쳐 그릴 그림 이름 또는 null]. 준비는 ../avatar-photo/draw.py와 같다"""
import gc,hashlib,json,os,sys,torch
from PIL import Image
from diffusers import Flux2KleinPipeline
torch.set_grad_enabled(False)
os.makedirs('t',exist_ok=True)
jobs=[(n,*v) for n,v in json.load(open(sys.argv[1])).items() if not os.path.exists(n+'.png')]
at=lambda s:'t/'+hashlib.sha1(s.encode()).hexdigest()+'.pt'
if any(not os.path.exists(at(j[1])) for j in jobs):
    p=Flux2KleinPipeline.from_pretrained(sys.argv[2],transformer=None,vae=None,torch_dtype=torch.bfloat16)
    for j in jobs:
        if not os.path.exists(at(j[1])): torch.save(p.encode_prompt(prompt=j[1],device='cpu')[0].float(),at(j[1]))
    del p; gc.collect()
p=Flux2KleinPipeline.from_pretrained(sys.argv[2],text_encoder=None,tokenizer=None,torch_dtype=torch.bfloat16)
for n,t,s,r in jobs:
    im=Image.open(r+'.png').convert('RGB') if r else None
    p(image=im,prompt_embeds=torch.load(at(t)).to(torch.bfloat16),height=640,width=640,num_inference_steps=4,guidance_scale=1.0,generator=torch.Generator().manual_seed(s)).images[0].save(n+'.png')
    print(n,flush=True)
