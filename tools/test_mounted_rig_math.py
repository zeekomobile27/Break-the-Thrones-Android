"""Fast deterministic math regression tests; no asset generation or Blender."""
import unittest
import numpy as np
from mounted_rig_math import (qmatrix,matrixq,slerp,rotation,aim_rotation,two_link,
    deform,rest_from_pose,attachment,envelope_penetration)

class MountedMathTest(unittest.TestCase):
    def test_quaternion_roundtrip_and_sign(self):
        for axis in ([1,0,0],[0,1,0],[0,0,1],[1,2,3]):
            for angle in (0,.03,1.2,np.pi,-2.8):
                m=rotation(axis,angle)
                np.testing.assert_allclose(qmatrix(matrixq(m)),m,atol=1e-8)
                self.assertAlmostEqual(np.linalg.det(m),1)
        q=matrixq(rotation([0,0,1],.75))
        np.testing.assert_allclose(qmatrix(slerp(q,-q,.5)),qmatrix(q),atol=1e-9)
    def test_aim_changes_direction_without_stretch(self):
        a=np.array([0.,1.,0.]);b=np.array([0.,-1.,0.])
        np.testing.assert_allclose(aim_rotation(a,b)@a,b,atol=1e-9)
        np.testing.assert_allclose(aim_rotation(a,np.array([1.,0.,0.]))@a,[1,0,0],atol=1e-9)
    def test_exact_two_link_and_impossible_reach(self):
        a=np.array([0.,1.,0.]);b=np.array([.3,.3,.2])
        elbow=two_link(a,b,.43,.44,[1,0,1])
        self.assertAlmostEqual(np.linalg.norm(elbow-a),.43)
        self.assertAlmostEqual(np.linalg.norm(b-elbow),.44)
        with self.assertRaises(ValueError):two_link(a,[0,4,0],.43,.44,[1,0,1])
    def test_inverse_skinning_seated_garment(self):
        mats=np.array([np.eye(4),np.eye(4)])
        mats[0][:3,:3]=rotation([1,0,0],.32);mats[0][:3,3]=[.1,.25,0]
        mats[1][:3,:3]=rotation([0,0,1],-.17)
        target=np.array([.2,.7,.3]);j=np.array([0,1,0,0]);w=np.array([.7,.3,0,0])
        rest=rest_from_pose(target,j,w,mats)
        np.testing.assert_allclose(deform(rest[None,:],j[None,:],w[None,:],mats)[0],target,atol=1e-9)
    def test_scale_free_attachment(self):
        rest=np.eye(4);rest[:3,3]=[0,1.3,-.15]
        current=rest.copy();current[:3,:3]=rotation([0,0,1],.1);current[:3,3]+=[0,.04,0]
        seat=np.array([0,1.7,-.15]);root=np.array([0,.93,-.06])
        delta,origin=attachment(rest,current,seat,.86,root)
        expected=(current@np.linalg.inv(rest)@np.r_[seat,1.])[:3]*.86
        np.testing.assert_allclose(origin+delta@root,expected)
        np.testing.assert_allclose(delta.T@delta,np.eye(3),atol=1e-9)
    def test_envelope_flags_deep_overlap_not_outside(self):
        theta=np.linspace(0,2*np.pi,80,endpoint=False)
        torso=np.array([[.3*np.cos(t),1.1+.4*np.sin(t),z] for z in np.linspace(-.5,.5,51) for t in theta])
        pts=np.array([[0,1.1,0],[.31,1.1,0],[.7,1.1,0],[0,1.1,.9]])
        r=envelope_penetration(pts,torso)
        self.assertEqual(r['deep_count'],1)
        self.assertGreater(r['max_depth_m'],.25)
if __name__=='__main__':unittest.main()
