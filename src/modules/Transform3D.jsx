import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'

export default function Transform3D() {
  return (
    <section>
      <h2>Transformaciones lineales 3D</h2>

      <div style={{ height: 400 }}>
        <Canvas camera={{ position: [4, 3, 5] }}>
          <ambientLight intensity={0.8} />
          <directionalLight position={[5, 5, 5]} />

          {/* Cubo unitario: de (0,0,0) a (1,1,1) */}
          <mesh position={[0.5, 0.5, 0.5]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#facc15" />
          </mesh>

          {/* Ejes: rojo = x, verde = y, azul = z */}
          <axesHelper args={[3]} />

          {/* Permite girar la escena con el mouse */}
          <OrbitControls />
        </Canvas>
      </div>
    </section>
  )
}