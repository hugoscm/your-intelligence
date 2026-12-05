// Compatibility for the Q4_K matvec emitted by the pinned Unkernel runtime.
// Match the translated source, since shader and pipeline IDs vary by run.
export function installAdrenoShaderWorkaround(onReplacement) {
    const prototype = GPUDevice.prototype;
    const createShaderModule = prototype.createShaderModule;
    prototype.createShaderModule = function (descriptor) {
        const source = descriptor.code;
        if (source.length === 31922 && fingerprint(source) === 0x19759a7d) {
            onReplacement();
            return createShaderModule.call(this, { ...descriptor, code: q4kMatvec });
        }
        return createShaderModule.call(this, descriptor);
    };
}

function fingerprint(source) {
    let hash = 2166136261;
    for (let index = 0; index < source.length; index++) {
        hash = Math.imul(hash ^ source.charCodeAt(index), 16777619);
    }
    return hash >>> 0;
}

// Same push constants, buffers, and dispatch geometry as the original.
// Each lane reads one weight per 32-weight group of a 256-weight Q4_K block.
const q4kMatvec = `

struct type_5 {
    member: u32,
    member_1: u32,
    member_2: u32,
    member_3: u32,
    member_4: u32,
    member_5: u32,
    member_6: u32,
    member_7: u32,
    member_8: u32,
    member_9: u32,
    member_10: u32,
    member_11: u32,
    member_12: u32,
}

struct type_11 {
    member: array<f32>,
}

struct type_16 {
    member: array<vec4<f32>>,
}

struct type_18 {
    member: array<u32>,
}

@group(1) @binding(0)
var<uniform> global_1: type_5;
@group(0) @binding(6)
var<storage, read_write> global_3: type_11;
@group(0) @binding(8)
var<storage, read_write> global_4: type_11;
@group(0) @binding(4)
var<storage, read_write> global_5: type_11;
@group(0) @binding(2)
var<storage, read_write> global_6: type_16;
@group(0) @binding(0)
var<storage, read_write> global_9: type_18;

var<workgroup> partial: array<f32, 32>;
fn loadByte(offset: u32) -> u32 {
  return (global_9.member[offset / 4u] >> ((offset % 4u) * 8u)) & 255u;
}
@compute @workgroup_size(32)
fn main(@builtin(workgroup_id) wg:vec3<u32>, @builtin(local_invocation_index) lane:u32, @builtin(num_workgroups) dims:vec3<u32>) {
  let first = 2u*(wg.x+dims.x*wg.z);
  let batch=wg.y+global_1.member_8;
  var matrix=0u;
  if (batch != 0u) {
    matrix=((batch/global_1.member_10)/global_1.member_12)*global_1.member_9+(batch%global_1.member_10)/global_1.member_11;
  }
  let blocks=global_1.member/256u;
  for(var r=0u;r<2u;r++){
    let row=first+r;
    if(row>=global_1.member_3){return;}
    var total=0.0;
    for(var b=0u;b<blocks;b++){
      let base=(matrix*(global_1.member_4/256u)+row*blocks+b)*144u;
      let dm=unpack2x16float(global_9.member[base/4u]);
      for(var group=0u;group<8u;group++){
        var sc=0u; var mn=0u;
        if(group<4u){sc=loadByte(base+4u+group)&63u;mn=loadByte(base+8u+group)&63u;}
        else{let v=loadByte(base+8u+group);sc=(v&15u)|((loadByte(base+group)>>6u)<<4u);mn=(v>>4u)|((loadByte(base+4u+group)>>6u)<<4u);}
        let q=(loadByte(base+16u+32u*(group/2u)+lane)>>(4u*(group%2u)))&15u;
        let x=batch*global_1.member_5+b*256u+group*32u+lane;
        let y=global_6.member[x/4u][x%4u];
        total+=y*(dm.x*f32(sc)*f32(q)-dm.y*f32(mn));
      }
    }
    partial[lane]=total;workgroupBarrier();
    for(var stride=16u;stride>0u;stride>>=1u){
      if(lane<stride){partial[lane]+=partial[lane+stride];}workgroupBarrier();
    }
    if(lane==0u){let dest=batch*global_1.member_6+row;var sum=partial[0];if((global_1.member_7&1u)!=0u){sum+=global_3.member[dest];}if((global_1.member_7&2u)!=0u){sum+=global_4.member[dest];}global_5.member[dest]=sum;}
    workgroupBarrier();
  }
}
`;
