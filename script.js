let gl = null;
let referenceSpace = null;
let shaderProgram = null;
let texture = null;
let vertexBuffer = null;
let texCoordBuffer = null;

// Vertex shader program
// Vertex shader program
const vsSource = `
    attribute vec4 aVertexPosition;
    attribute vec2 aTextureCoord;
    uniform mat4 uModelViewMatrix;
    uniform mat4 uProjectionMatrix;
    varying mediump vec2 vTextureCoord;
    void main(void) {
        gl_Position = uProjectionMatrix * uModelViewMatrix * aVertexPosition;
        vTextureCoord = aTextureCoord;
    }
`;

// Fragment shader program
const fsSource = `
    precision mediump float;
    varying mediump vec2 vTextureCoord;
    uniform sampler2D uSampler;
    void main(void) {
        vec4 c = texture2D(uSampler, vTextureCoord);
        // Blue screen chroma key: discard if blue is dominant and high
        if (c.b > 0.6 && c.r < 0.4 && c.g < 0.4) discard;
        gl_FragColor = c;
    }
`;

// Are we ready to party?
(() => {
  navigator.xr
    .isSessionSupported("immersive-ar")
    .then((supported) => {
      if (!supported) {
        const enterArBtn = document.getElementById("enter-ar-btn");
        enterArBtn.innerText = "AR Not Supported";
        enterArBtn.disabled = true;
      }
    })
    .catch((err) => {
      console.error("Error checking XR support:", err);
    });
})();

// Get the party started
async function start() {
  try {
    const session = await navigator.xr.requestSession("immersive-ar", {
        optionalFeatures: ['dom-overlay'],
        domOverlay: { root: document.body }
    });

    session.addEventListener("end", () => (session = null));

    // Create WebGL context
    const canvas = document.createElement("canvas");
    gl = canvas.getContext("webgl", { xrCompatible: true });

    // Initialize shaders and buffers
    if (!initShaderProgram(gl, vsSource, fsSource)) {
        return; // Stop if shader initialization failed
    }
    initBuffers(gl);

    // Disable blending (using discard instead)
    gl.disable(gl.BLEND);
    
    // Load texture
    texture = loadTexture(gl, 'chair_blue.png');

    // Set up WebGL layer
    const layer = new XRWebGLLayer(session, gl);
    session.updateRenderState({ baseLayer: layer });

    // Get reference space
    referenceSpace = await session.requestReferenceSpace("local");

    session.requestAnimationFrame(onFrame);
  } catch (error) {
    console.error("Failed to start XRSession:", error);
    alert("Failed to start AR: " + error.message);
  }
}

function initShaderProgram(gl, vsSource, fsSource) {
    const vertexShader = loadShader(gl, gl.VERTEX_SHADER, vsSource);
    const fragmentShader = loadShader(gl, gl.FRAGMENT_SHADER, fsSource);

    if (!vertexShader || !fragmentShader) {
        return null;
    }

    shaderProgram = gl.createProgram();
    gl.attachShader(shaderProgram, vertexShader);
    gl.attachShader(shaderProgram, fragmentShader);
    gl.linkProgram(shaderProgram);

    if (!gl.getProgramParameter(shaderProgram, gl.LINK_STATUS)) {
        const info = gl.getProgramInfoLog(shaderProgram);
        console.error('Unable to initialize the shader program: ' + info);
        alert('Shader Link Error: ' + info);
        return null;
    }

    shaderProgram.program = shaderProgram;
    shaderProgram.attribLocations = {
        vertexPosition: gl.getAttribLocation(shaderProgram, 'aVertexPosition'),
        textureCoord: gl.getAttribLocation(shaderProgram, 'aTextureCoord'),
    };
    shaderProgram.uniformLocations = {
        projectionMatrix: gl.getUniformLocation(shaderProgram, 'uProjectionMatrix'),
        modelViewMatrix: gl.getUniformLocation(shaderProgram, 'uModelViewMatrix'),
        uSampler: gl.getUniformLocation(shaderProgram, 'uSampler'),
    };
    return true;
}

function loadShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const info = gl.getShaderInfoLog(shader);
        console.error('An error occurred compiling the shaders: ' + info);
        alert('Shader Compile Error (' + (type === gl.VERTEX_SHADER ? 'Vertex' : 'Fragment') + '): ' + info);
        gl.deleteShader(shader);
        return null;
    }
    return shader;
}

function initBuffers(gl) {
    // Position buffer (simple quad)
    const positions = [
        -0.5,  0.5, -2.0,
         0.5,  0.5, -2.0,
        -0.5, -0.5, -2.0,
         0.5, -0.5, -2.0,
    ];
    vertexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);

    // Texture coordinate buffer
    const textureCoordinates = [
        0.0, 0.0,
        1.0, 0.0,
        0.0, 1.0,
        1.0, 1.0,
    ];
    texCoordBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, texCoordBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(textureCoordinates), gl.STATIC_DRAW);
}

function loadTexture(gl, url) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);

    // Put a single pixel in the texture so we can use it immediately.
    const level = 0;
    const internalFormat = gl.RGBA;
    const width = 1;
    const height = 1;
    const border = 0;
    const srcFormat = gl.RGBA;
    const srcType = gl.UNSIGNED_BYTE;
    const pixel = new Uint8Array([0, 0, 255, 255]);  // opaque blue
    gl.texImage2D(gl.TEXTURE_2D, level, internalFormat,
                  width, height, border, srcFormat, srcType,
                  pixel);

    const image = new Image();
    image.onload = function() {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, level, internalFormat,
                      srcFormat, srcType, image);
        
        // WebGL1 has different requirements for power of 2 images
        // vs non power of 2 images so check if the image is a
        // power of 2 in both dimensions.
        if (isPowerOf2(image.width) && isPowerOf2(image.height)) {
           gl.generateMipmap(gl.TEXTURE_2D);
        } else {
           gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
           gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
           gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        }
    };
    image.src = url;

    return texture;
}

function isPowerOf2(value) {
    return (value & (value - 1)) == 0;
}

function onFrame(time, frame) {
  const session = frame.session;
  session.requestAnimationFrame(onFrame);

  // Bind the framebuffer
  gl.bindFramebuffer(gl.FRAMEBUFFER, session.renderState.baseLayer.framebuffer);

  // Clear the framebuffer to transparent to allow camera feed to show through
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // Get viewer pose
  const pose = frame.getViewerPose(referenceSpace);

  if (pose) {
    const view = pose.views[0]; // Just use the first view for simplicity in this basic example
    const viewport = session.renderState.baseLayer.getViewport(view);
    gl.viewport(viewport.x, viewport.y, viewport.width, viewport.height);

    gl.useProgram(shaderProgram);

    // Bind vertex buffer
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.vertexAttribPointer(shaderProgram.attribLocations.vertexPosition, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(shaderProgram.attribLocations.vertexPosition);

    // Bind texture coordinate buffer
    gl.bindBuffer(gl.ARRAY_BUFFER, texCoordBuffer);
    gl.vertexAttribPointer(shaderProgram.attribLocations.textureCoord, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(shaderProgram.attribLocations.textureCoord);

    // Bind texture
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(shaderProgram.uniformLocations.uSampler, 0);

    // Set uniforms
    gl.uniformMatrix4fv(shaderProgram.uniformLocations.projectionMatrix, false, view.projectionMatrix);
    gl.uniformMatrix4fv(shaderProgram.uniformLocations.modelViewMatrix, false, view.transform.inverse.matrix);

    // Draw
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
