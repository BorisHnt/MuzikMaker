from pathlib import Path
import hashlib
import json
import sys
import wave
import zipfile

root=Path(__file__).resolve().parent
result=root/"resultats"

def pack(name,files):
    path=root.parent/f"HAINEUX555-{name}.zip"
    with zipfile.ZipFile(path,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
        for f in sorted(set(files)):
            z.write(f,f.relative_to(root))
    with zipfile.ZipFile(path) as z:
        bad=z.testzip()
        if bad:
            raise OSError(bad)
        print(path.name,len(z.namelist()),path.stat().st_size,flush=True)

def files(*groups):
    return [p for group in groups for p in (result/group).rglob("*")
            if p.is_file() and p.suffix in {".csv",".cir",".json",".wav",".png",".log"}]

if "amplis" in sys.argv:
    pack("amplis",files("amplis","amplis-complements","associations"))
elif "perturbations" in sys.argv:
    pack("perturbations",files("perturbations","variations"))
else:
    info={}
    for path in (root/"modeles-locaux").rglob("*"):
        if path.suffix.casefold() in {".lib",".sub",".301"}:
            info[str(path.relative_to(root)).replace("\\","/")]=hashlib.sha256(path.read_bytes()).hexdigest()
    manifest=root/"empreintes-modeles.json"
    manifest.write_text(json.dumps(info,indent=2),encoding="utf-8")
    pack("scripts-et-mesures",list(root.glob("*.py"))+list(result.glob("*.csv"))+[manifest])
    wavs=list(result.rglob("*.wav"))
    for path in wavs:
        with wave.open(str(path),"rb") as audio:
            assert audio.getframerate() in (48000,96000)
            assert audio.getnframes()>0 and audio.getsampwidth()==2
    print(f"{len(wavs)} WAV verified")

