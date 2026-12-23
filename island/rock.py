"""Bakes only the ground again, for changes to the rock. Run with: python build.py rock"""
src=open(HERE+'bake.py').read()
exec(src[:src.index('bpy.ops.object.select_all')]); exec(src[src.index('def bake_tex'):src.index('def bake_vert')]); exec(src[src.index('def export'):src.index('for o,n in((terrain')]); export(terrain,'terrain')
for when in('day','night'): light(when); bake_tex(terrain,'terrain_'+when,2048,int(sys.argv[2]) if len(sys.argv)>2 else 56)
print('DONE',flush=True)
