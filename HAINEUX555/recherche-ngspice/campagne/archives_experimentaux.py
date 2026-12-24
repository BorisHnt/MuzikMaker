from pathlib import Path
import wave
import zipfile

root=Path(__file__).resolve().parent
result=root/"resultats"/"amplis-experimentaux"
files=[p for p in result.rglob("*") if p.is_file()]
wavs=[p for p in files if p.suffix==".wav"]
assert len(wavs)==20
for p in wavs:
    with wave.open(str(p),"rb") as w:
        assert w.getframerate() in (48000,96000)
        assert w.getnframes()==w.getframerate()//5
        assert w.getsampwidth()==2
files += [root/"campagne.py",root/"amplis_experimentaux.py",root/"experimentaux_comparatif.py"]
files += list((root/"resultats").glob("amplis-experimentaux*.csv"))
archive=root.parent/"HAINEUX555-amplis-experimentaux.zip"
with zipfile.ZipFile(archive,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
    for p in sorted(files):
        z.write(p,p.relative_to(root.parent))
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    print(len(z.namelist()),archive.stat().st_size)

