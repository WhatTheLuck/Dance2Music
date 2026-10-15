import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import * as THREE from 'three'
import type { PerformancePulse } from '../types/performance'

export interface ThreePulseFieldHandle {
  burst: (pulse: Omit<PerformancePulse, 'id' | 'createdAt'>) => void
}

const PARTICLE_COUNT = 720

export const ThreePulseField = forwardRef<ThreePulseFieldHandle>(function ThreePulseField(_, forwardedRef) {
  const mountRef = useRef<HTMLDivElement>(null)
  const burstRef = useRef<(pulse: Omit<PerformancePulse, 'id' | 'createdAt'>) => void>(() => undefined)

  useImperativeHandle(forwardedRef, () => ({ burst: (pulse) => burstRef.current(pulse) }), [])

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: true,
      powerPreference: 'high-performance',
    })
    renderer.setClearColor(0x000000, 0)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    mount.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10)
    camera.position.z = 2

    const positions = new Float32Array(PARTICLE_COUNT * 3)
    const velocities = new Float32Array(PARTICLE_COUNT * 2)
    const lives = new Float32Array(PARTICLE_COUNT)
    const sizes = new Float32Array(PARTICLE_COUNT)
    let cursor = 0

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('aLife', new THREE.BufferAttribute(lives, 1))
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aLife;
        attribute float aSize;
        varying float vLife;
        void main() {
          vLife = aLife;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * aLife;
        }
      `,
      fragmentShader: `
        varying float vLife;
        void main() {
          vec2 p = gl_PointCoord - vec2(0.5);
          float falloff = smoothstep(0.5, 0.0, length(p));
          gl_FragColor = vec4(0.72, 1.0, 0.14, falloff * vLife * 0.78);
        }
      `,
    })
    scene.add(new THREE.Points(geometry, material))

    const clock = new THREE.Clock()
    let running = false
    const animate = () => {
      const dt = Math.min(0.033, clock.getDelta())
      let active = 0
      for (let particle = 0; particle < PARTICLE_COUNT; particle += 1) {
        if (lives[particle] <= 0) continue
        active += 1
        const p3 = particle * 3
        const p2 = particle * 2
        positions[p3] += velocities[p2] * dt
        positions[p3 + 1] += velocities[p2 + 1] * dt
        velocities[p2] *= 0.982
        velocities[p2 + 1] *= 0.982
        lives[particle] = Math.max(0, lives[particle] - dt * 0.72)
      }
      geometry.attributes.position.needsUpdate = true
      geometry.attributes.aLife.needsUpdate = true
      renderer.render(scene, camera)
      if (active === 0 || document.hidden) {
        renderer.setAnimationLoop(null)
        running = false
      }
    }

    const startLoop = () => {
      if (running || document.hidden) return
      running = true
      clock.start()
      renderer.setAnimationLoop(animate)
    }

    burstRef.current = (pulse) => {
      const count = reduceMotion ? 8 : Math.round(14 + pulse.strength * 22)
      for (let index = 0; index < count; index += 1) {
        const particle = cursor % PARTICLE_COUNT
        cursor += 1
        const p3 = particle * 3
        const p2 = particle * 2
        const angle = Math.random() * Math.PI * 2
        const speed = reduceMotion ? 0 : (0.12 + Math.random() * 0.42) * (0.55 + pulse.strength)
        positions[p3] = pulse.point.x * 2 - 1
        positions[p3 + 1] = 1 - pulse.point.y * 2
        positions[p3 + 2] = Math.random() * 0.2
        velocities[p2] = Math.cos(angle) * speed
        velocities[p2 + 1] = Math.sin(angle) * speed
        lives[particle] = 1
        sizes[particle] = 3 + Math.random() * 7
      }
      geometry.attributes.position.needsUpdate = true
      geometry.attributes.aLife.needsUpdate = true
      geometry.attributes.aSize.needsUpdate = true
      startLoop()
    }

    const resize = () => {
      const { width, height } = mount.getBoundingClientRect()
      renderer.setSize(width, height, false)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(mount)
    resize()

    renderer.render(scene, camera)

    return () => {
      observer.disconnect()
      renderer.setAnimationLoop(null)
      geometry.dispose()
      material.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  return <div ref={mountRef} className="three-pulse-field" aria-hidden="true" />
})
