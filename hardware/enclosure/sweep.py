from manifold3d import Manifold
import sys; BT=float(sys.argv[1])
import make_pods as mp
mp.BOARD_Z=mp.LID+0.2+BT+0.2
def clash(L,W,H,r,f):
    _,s,l=mp.make('x',L,W,H,r,f); body=s+l; t=0
    for a,b,h,z,x in ((30,20,BT,mp.LID+0.2,0),(21,17.8,3.6,mp.BOARD_Z,-(L/2-mp.WALL-0.4-10.5))):
        t+=(Manifold.cube([a,b,h],center=True).translate([x,0,z+h/2])^body).volume()
    return t
for name,L,W,H,r,f in mp.DESIGNS:
    for edge in (2.0,1.4,1.0):
        mp.EDGE=edge
        for h in (12.5,13.0,13.5,14.0):
            for rr in (r, r-2):
                c=clash(L,W,h,rr,f)
                if c<0.01: print(name,'OK edge',edge,'H',h,'r',rr); break
            else: continue
            break
        else: continue
        break
    else: print(name,'no fit in sweep')
