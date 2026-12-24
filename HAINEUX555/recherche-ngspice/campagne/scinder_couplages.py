from pathlib import Path
import shutil
import zipfile

dest=Path("HAINEUX555")
with zipfile.ZipFile(dest/"HAINEUX555-couplages-555.zip") as src:
    for label,functional in (("BJT",False),("fonctionnels",True)):
        path=dest/f"HAINEUX555-couplages-555-{label}.zip"
        with zipfile.ZipFile(path,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
            for n in src.namelist():
                parts=n.split("/")
                if len(parts)>4 and parts[3]=="555" and parts[4].startswith("F-")!=functional:
                    continue
                with src.open(n) as i,z.open(n,"w") as o:
                    shutil.copyfileobj(i,o,length=1024*1024)
        with zipfile.ZipFile(path) as check:
            assert check.testzip() is None
            assert path.stat().st_size<104857600
            print(path.name,path.stat().st_size,flush=True)

