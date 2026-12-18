import { useState } from 'react'
import { Icon } from '../../campus-update/components/Icons.jsx'
import { Modal } from '../../campus-update/components/Modal.jsx'

const MAX_IMAGE_SIZE = 5 * 1024 * 1024

// Backend 12/12/2026: TargetAudience is an integer enum.
// Verified against the API: 0 -> Students + Staff, 1 -> Students, 2 -> Staff.
const TARGETS = [
  { id: 'both', label: 'Students and staff', api: 0 },
  { id: 'students', label: 'Students only', api: 1 },
  { id: 'staff', label: 'Staff only', api: 2 },
]
const targetLabel = (id) => TARGETS.find((t) => t.id === id)?.label || TARGETS[0].label

function readImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const image = new Image()
      image.onload = () => {
        try {
          const scale = Math.min(1, 1280 / Math.max(image.width, image.height))
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.round(image.width * scale))
          canvas.height = Math.max(1, Math.round(image.height * scale))
          const context = canvas.getContext('2d')
          if (!context) throw new Error('Could not process this image. Try another file.')
          context.drawImage(image, 0, 0, canvas.width, canvas.height)
          resolve({ name: file.name, src: canvas.toDataURL('image/jpeg', 0.75) })
        } catch {
          reject(new Error('Could not process this image. Try another file.'))
        }
      }
      image.onerror = () => reject(new Error('Could not read this image. Try another file.'))
      if (typeof reader.result !== 'string') {
        reject(new Error('Could not read this image. Try another file.'))
        return
      }
      image.src = reader.result
    }
    reader.onerror = () => reject(new Error('Could not read this image. Try another file.'))
    reader.readAsDataURL(file)
  })
}

export default function EmergencyBroadcastDialog({ institutionName, onClose, onSend }) {
  const [stage, setStage] = useState('compose')
  const [title, setTitle] = useState('')
  const [target, setTarget] = useState('both')
  const [message, setMessage] = useState('')
  const [image, setImage] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const selectImage = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setError('Choose a JPG or PNG image.')
      event.target.value = ''
      return
    }
    if (file.size > MAX_IMAGE_SIZE) {
      setError('Image must be 5MB or smaller.')
      event.target.value = ''
      return
    }
    try {
      setImage(await readImage(file))
      setError('')
    } catch (readError) {
      setError(readError.message)
      event.target.value = ''
    }
  }

  const continueToConfirmation = (event) => {
    event.preventDefault()
    if (title.trim().length < 3) {
      setError('Enter an alert headline of at least 3 characters.')
      return
    }
    if (message.trim().length < 10) {
      setError('Write an alert message of at least 10 characters.')
      return
    }
    setError('')
    setStage('confirm')
  }

  const send = async () => {
    setSaving(true)
    try {
      await onSend({
        title: title.trim(),
        message: message.trim(),
        targetAudience: TARGETS.find((t) => t.id === target)?.api ?? 0,
        audienceLabel: targetLabel(target),
      })
      setStage('success')
    } catch (sendError) {
      const message = sendError?.status === 403
        ? 'Your account is not allowed to broadcast emergency alerts — only a lead school administrator can. Ask your admin to raise your permissions, or send this as a normal announcement instead.'
        : (sendError.message || 'Could not send the emergency alert. Try again.')
      setError(message)
      setStage('compose')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="source-page">
      {stage === 'compose' && (
        <Modal title="Broadcast Emergency Alert" onClose={onClose} size="emergency-compose">
          <form onSubmit={continueToConfirmation} noValidate>
            <div className="modal-b emergency-compose-body">
              <p className="emergency-subtitle">They can publish only for {institutionName}.</p>
              <label className="emergency-field">
                <span>Article Headline <b>*</b></span>
                <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Enter alert headline" autoComplete="off" />
              </label>
              <label className="emergency-field">
                <span>Audience <b>*</b></span>
                <select value={target} onChange={(event) => setTarget(event.target.value)}>
                  {TARGETS.map((option) => (
                    <option key={option.id} value={option.id}>{option.label}</option>
                  ))}
                </select>
              </label>
              <div className="emergency-field">
                <label htmlFor="emergency-message">Message <b>*</b></label>
                <div className="emergency-message">
                  <div className="emergency-format" aria-hidden="true">
                    <b>B</b><i>I</i><Icon n="link" s={15} /><Icon n="list" s={16} />
                  </div>
                  <textarea id="emergency-message" value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Write full alert message..." rows={6} />
                </div>
              </div>
              {error && <p className="emergency-error" role="alert">{error}</p>}
            </div>
            <div className="modal-f emergency-compose-actions">
              <button type="button" className="btn btn-line" onClick={onClose}>Cancel</button>
              <button type="submit" className="btn btn-danger"><Icon n="mega" s={15} />Send broadcast</button>
            </div>
                <p className="admin-audience-note" style={{ margin: '8px 0 0', fontSize: 13, color: '#6B7280' }}>
        Sent to {targetLabel(target).toLowerCase()} at this institution. This alert bypasses notification preferences.
      </p>
</form>
        </Modal>
      )}
      {stage === 'confirm' && (
        <Modal title="Confirm emergency broadcast" onClose={onClose} size="emergency-confirm">
          <div className="emergency-confirm-content">
            <span className="emergency-confirm-icon"><Icon n="warning" s={42} /></span>
            <h2>Are you sure you want to proceed?</h2>
            <p>This emergency broadcast will be sent to all active {targetLabel(target).toLowerCase()} of <b>{institutionName}</b>.</p>
          </div>
          <div className="modal-f emergency-confirm-actions">
            <button type="button" className="btn btn-line" onClick={() => setStage('compose')}>Cancel</button>
            <button type="button" className="btn btn-solid" onClick={send} disabled={saving}>
              {saving ? 'Sending...' : <>Proceed <Icon n="send" s={15} /></>}
            </button>
          </div>
        </Modal>
      )}
      {stage === 'success' && (
        <Modal title="Emergency broadcast sent" onClose={onClose} size="emergency-confirm">
          <div className="emergency-confirm-content">
            <span className="emergency-success-icon"><Icon n="check" s={42} /></span>
            <h2>Emergency broadcast has been sent successfully</h2>
            <p>This emergency broadcast has been recorded for {institutionName}.</p>
          </div>
          <div className="modal-f emergency-confirm-actions">
            <button type="button" className="btn btn-line" onClick={onClose}>Close</button>
            <button type="button" className="btn btn-solid" onClick={onClose}>Back to dashboard</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
