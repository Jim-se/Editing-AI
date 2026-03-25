import json
from pathlib import Path

manifest_path = Path(r"y:\Projects\AI Editor\Workbench\Batch\James 1\Master_Manifest_James 1.json")
with open(manifest_path, "r", encoding="utf-8") as f:
    manifest = json.load(f)

for clip in manifest.get("clips_data", []):
    clip_id = clip.get('clip_id')
    vd = clip.get("visual_description")
    vd_type = type(vd).__name__
    
    msg = f"Clip {clip_id}: VD type: {vd_type}"
    if isinstance(vd, dict):
        segs = vd.get('segments')
        segs_type = type(segs).__name__
        msg += f", segments type: {segs_type}"
    
    print(msg)
