from pathlib import Path
import zipfile
base=Path("HAINEUX555")
paths={
 "dsp":["campagne/kr1006vi1.py"],
 "patchbay":["HAINEUX555-patchbay-presets.json"],
}
for label, add in paths.items():
 p=base/f"HAINEUX555-dynamique-{label}.zip"
 with zipfile.ZipFile(p,"a",compression=zipfile.ZIP_DEFLATED) as z:
  for x in add:
   if x not in z.namelist():z.write(base/x,x)
 with zipfile.ZipFile(p) as z:assert z.testzip() is None
