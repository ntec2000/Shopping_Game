"""얼굴끼리 닮은 정도를 잰다. 만들 때만 쓰고 앱에는 넣지 않는다. DIR에 그림과 marks.json이 있어야 한다.
쓰기: python scripts/avatar-photo/same.py face_recognition_sface_2021dec.onnx DIR w m
모델: https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface (Apache-2.0)"""
import sys,json,cv2,numpy as np
D=sys.argv[2]; LM=json.load(open(D+'/marks.json'))
net=cv2.dnn.readNetFromONNX(sys.argv[1])
T=np.array([[38.2946,51.6963],[73.5318,51.5014],[56.0252,71.7366],[41.5493,92.3655],[70.7299,92.2041]],np.float32)
def emb(k):
    l=np.array(LM[k],np.float32); m=lambda *i:l[list(i)].mean(0)
    P=np.array([m(33,133),m(263,362),l[4],l[61],l[291]],np.float32)
    A,_=cv2.estimateAffinePartial2D(P,T); im=cv2.warpAffine(cv2.imread(f'{D}/{k}.png'),A,(112,112))
    net.setInput(cv2.dnn.blobFromImage(im,1,(112,112),(0,0,0),True)); v=net.forward().ravel(); return v/np.linalg.norm(v)
for g in sys.argv[3:]:
    K=sorted([k for k in LM if k[0]==g],key=lambda k:int(k[1:])); E=np.array([emb(k) for k in K]); S=E@E.T; o=S[np.triu_indices(len(K),1)]; np.fill_diagonal(S,-1)
    print(g,len(K),'평균 %.3f'%o.mean(),'같은 사람으로 보이는 쌍(>.363) %.0f%%'%(100*(o>.363).mean()),'가장 닮은 짝 중앙값 %.3f'%np.median(S.max(1)))
    i=np.argsort(-S.max(1))[:8]; print('  ',[(K[j],K[S[j].argmax()],round(float(S[j].max()),2)) for j in i])
