import os
import subprocess
import sys
from pathlib import Path

def run_scripts():
    """
    Finds and runs all Python scripts in the current directory that follow
    the naming convention 'N)name.py', in numerical order.
    """
    edit_dir = Path(__file__).parent
    scripts = []
    
    # Find all .py files that start with a number followed by )
    for item in edit_dir.iterdir():
        # Exclude this runner script itself
        if item.is_file() and item.suffix == '.py' and item.name != Path(__file__).name:
            name = item.name
            if ')' in name:
                prefix = name.split(')')[0]
                if prefix.isdigit():
                    scripts.append(item)
    
    # Sort scripts numerically by the number before the )
    scripts.sort(key=lambda x: int(x.name.split(')')[0]))
    
    if not scripts:
        print("No numbered scripts found to run.")
        return

    print("=" * 50)
    print(f"FOUND {len(scripts)} SCRIPTS TO EXECUTE SEQUENTIALLY:")
    for s in scripts:
        print(f"  - {s.name}")
    print("=" * 50)
    
    for script in scripts:
        print(f"\n[STARTING] {script.name}")
        print("-" * 30)
        try:
            # Use sys.executable to ensure the same Python environment is used
            # We run the script with its parent directory as the working directory
            # Pass any arguments received by this script to the child script
            args = [sys.executable, str(script)] + sys.argv[1:]
            result = subprocess.run(args, check=True, cwd=str(edit_dir))
            print("-" * 30)
            print(f"[FINISHED] {script.name} (Exit Code: {result.returncode})")
        except subprocess.CalledProcessError as e:
            print("-" * 30)
            print(f"[ERROR] {script.name} failed with exit code {e.returncode}")
            print("Stopping the sequence to prevent cascading errors.")
            sys.exit(e.returncode)
        except Exception as e:
            print("-" * 30)
            print(f"[CRITICAL] Unexpected error running {script.name}: {e}")
            sys.exit(1)

    print("\n" + "=" * 50)
    print("ALL SCRIPTS COMPLETED SUCCESSFULLY!")
    print("=" * 50)

if __name__ == "__main__":
    run_scripts()
